import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { useWrongNoteStore } from './useWrongNoteStore';
import { useStudyProgressStore } from './useStudyProgressStore';
import { useQuestionMarkStore } from './useQuestionMarkStore';
import { flushPendingSync } from '../services/sync/practiceSync';
import type { PracticeQuestion, PracticeRecord, LastSessionSnapshot, AnswerBehaviorSignals } from '../types';
import type { AdaptiveReviewResult } from '@/services/adaptiveReviewService';
import { getTextbookQuestions, getQuestionById, loadExamQuestionsById } from '../data/questions';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { computeAdaptiveReviewForQuestion } from '@/services/adaptiveReviewService';
import { safeId } from '../utils/uuid';
import toast from 'react-hot-toast';

type PracticeMode = 'chapter' | 'exam' | 'wrong-questions' | 'weak-spot' | null;

/** 练习流程子状态——用于错题重做/弱项模式下的动画反馈 */
type PracticeFlowPhase =
  | 'idle'          // 等待作答
  | 'submitted'     // 刚提交，播放正确/错误动画
  | 'reviewing';    // 动画结束，展示解析

interface PracticeResult {
  question: PracticeQuestion;
  userAnswer: string;
  isCorrect: boolean;
  answeredAt: number;
  /** 关联的 PracticeRecord.id，供 AI 评分更新记录用 */
  recordId?: string;
  /** 简答题 AI 评分得分，用于 finishPractice 折算对题数 */
  score?: number;
  /** 简答题满分，用于 finishPractice 折算对题数 */
  maxScore?: number;
}


interface PracticeState {
  mode: PracticeMode;
  subject: string | null;
  chapter: string | null;
  questions: PracticeQuestion[];
  currentIndex: number;
  results: Record<string, PracticeResult>;
  isFinished: boolean;
  currentQuestion: PracticeQuestion | null;

  examTimeLimit: number;
  examStartTime: number | null;
  examElapsed: number;

  bookmarks: Set<string>;
  markedQuestions: Set<string>;

  /** 流程子状态：错题重做模式下控制动画→解析的过渡 */
  flowPhase: PracticeFlowPhase;
  /** 最近一次提交的正确性，驱动动画方向 */
  lastSubmitCorrect: boolean | null;

  /** 最近一次练习结果快照（持久化，离开页面后可恢复） */
  lastSession: LastSessionSnapshot | null;

  /** 考试计时器 interval ID，存入 store 避免 HMR 丢失引用 */
  timerInterval: ReturnType<typeof setInterval> | null;

  /** 正在提交答案的题目ID集合，防止快速双击重复提交 */
  submittingAnswers: Set<string>;

  /** 交卷幂等守卫：防止计时器到期与手动交卷并发导致重复写入 */
  isSubmitting: boolean;

  startChapterPractice: (subject: string, chapter: string) => Promise<boolean>;
  startExamPractice: (subject: string, timeLimitMinutes?: number) => Promise<void>;
  startExamPaperPractice: (examId: string, timeLimitMinutes?: number) => Promise<boolean>;
  startWrongQuestionPractice: (subject: string) => Promise<boolean>;
  startWrongQuestionPracticeByIds: (recordIds: string[], subject?: string) => Promise<boolean>;
  startWeakSpotPractice: (subject: string) => Promise<void>;
  startKnowledgePointPractice: (subject: string, questionIds: string[]) => Promise<void>;
  startBookmarkedPractice: (subject?: string) => Promise<void>;
  restoreLastSession: () => Promise<void>;
  clearLastSession: () => void;
  submitAnswer: (questionId: string, userAnswer: string, signals?: AnswerBehaviorSignals) => Promise<void>;
  advanceToReviewing: () => void;
  nextQuestion: () => void;
  prevQuestion: () => void;
  goToQuestion: (index: number) => void;
  finishPractice: () => void;
  reset: () => void;
  tickTimer: () => void;
  forceSubmit: () => Promise<void>;
  toggleBookmark: (questionId: string) => void;
  toggleMark: (questionId: string) => void;
}

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

export const usePracticeStore = create<PracticeState>((set, get) => ({
  mode: null,
  subject: null,
  chapter: null,
  questions: [],
  currentIndex: 0,
  results: {},
  isFinished: false,
  currentQuestion: null,
  examTimeLimit: 180,
  examStartTime: null,
  examElapsed: 0,

  bookmarks: new Set<string>(),
  markedQuestions: new Set<string>(),

  flowPhase: 'idle',
  lastSubmitCorrect: null,

  timerInterval: null,
  submittingAnswers: new Set<string>(),
  isSubmitting: false,

  lastSession: (() => {
    try {
      const raw = localStorage.getItem('daytrack-last-session');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  })(),

  goToQuestion: (index) => {
    const { questions } = get();
    if (index >= 0 && index < questions.length) {
      set({ currentIndex: index, currentQuestion: questions[index], flowPhase: 'idle', lastSubmitCorrect: null });
    }
  },

  toggleBookmark: async (questionId) => {
    const { subject, chapter, questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;

    await useQuestionMarkStore.getState().toggleMark(questionId, 'bookmark', question.subject || subject || '', question.chapter || chapter || undefined);

    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    set({ bookmarks: bookmarkedIds });
  },

  toggleMark: async (questionId) => {
    const { subject, chapter, questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;

    await useQuestionMarkStore.getState().toggleMark(questionId, 'marked', question.subject || subject || '', question.chapter || chapter || undefined);

    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    set({ markedQuestions: markedIds });
  },

  startChapterPractice: async (subject, chapter) => {
    const questions = getTextbookQuestions(subject, chapter);
    if (questions.length === 0) return false;
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    set({
      mode: 'chapter',
      subject,
      chapter,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
    return true;
  },

  startExamPractice: async (subject, timeLimitMinutes = 180) => {
    const chapterQuestions = getTextbookQuestions(subject);
    if (chapterQuestions.length === 0) return;

    // Fisher-Yates 洗牌，保证均匀分布（sort + Math.random 比较器分布有偏）
    const shuffled = [...chapterQuestions];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const a = shuffled[i];
      const b = shuffled[j];
      if (a === undefined || b === undefined) continue;
      [shuffled[i], shuffled[j]] = [b, a];
    }

    const timerInterval = get().timerInterval;
    if (timerInterval) {
      clearInterval(timerInterval);
      set({ timerInterval: null });
    }

    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    const now = Date.now();

    set({ timerInterval: setInterval(() => {
      const { examStartTime: startTime, examTimeLimit: limit } = get();
      if (!startTime) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      set({ examElapsed: elapsed });
      if (elapsed >= limit * 60) {
        get().forceSubmit();
      }
    }, 1000) });

    set({
      mode: 'exam',
      subject,
      chapter: null,
      questions: shuffled,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: shuffled[0],
      examTimeLimit: timeLimitMinutes,
      examStartTime: now,
      examElapsed: 0,
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
  },

  startExamPaperPractice: async (examId, timeLimitMinutes = 180) => {
    // 按需加载真题数据——首次触发 JSON import，后续从缓存读取
    const questions = await loadExamQuestionsById(examId);
    if (questions.length === 0) return false;

    // 题型排序优先级：单选题 → 多选题 → 判断题 → 填空题 → 简答题 → 论述题
    const TYPE_ORDER: Record<string, number> = {
      'single-choice': 1, 'choice': 1,
      'multi-choice': 2,
      'judgment': 3,
      'fill-blank': 4,
      'short-answer': 5,
      'essay': 6,
      'translation': 7,
      'writing': 8,
      'match': 9,
    };
    const sorted = [...questions].sort((a, b) => {
      const ta = TYPE_ORDER[a.type] ?? 99;
      const tb = TYPE_ORDER[b.type] ?? 99;
      if (ta !== tb) return ta - tb;
      // 同题型按题号数字升序（从 ID 末尾提取数字）
      const na = parseInt(a.id.match(/(\d+)$/)?.[1] || '0', 10);
      const nb = parseInt(b.id.match(/(\d+)$/)?.[1] || '0', 10);
      return na - nb;
    });

    const timerInterval = get().timerInterval;
    if (timerInterval) {
      clearInterval(timerInterval);
      set({ timerInterval: null });
    }

    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(examId);
    const now = Date.now();

    set({ timerInterval: setInterval(() => {
      const { examStartTime: startTime, examTimeLimit: limit } = get();
      if (!startTime) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      set({ examElapsed: elapsed });
      if (elapsed >= limit * 60) {
        get().forceSubmit();
      }
    }, 1000) });

    set({
      mode: 'exam',
      subject: examId,
      chapter: null,
      questions: sorted,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: sorted[0],
      examTimeLimit: timeLimitMinutes,
      examStartTime: now,
      examElapsed: 0,
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
    return true;
  },

  startWrongQuestionPractice: async (subject) => {
    const userId = getUserId();
    const records = await db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subject)
      .toArray();

    const seen = new Set<string>();
    const questions: PracticeQuestion[] = [];

    // 按题目ID排序：同试卷/章节的题聚集，题号递增
    records.sort((a, b) => a.questionId.localeCompare(b.questionId));

    for (const record of records) {
      if (seen.has(record.questionId)) continue;
      seen.add(record.questionId);
      const q = getQuestionById(record.questionId);
      if (q) questions.push(q);
    }

    if (questions.length === 0) return false;
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    set({
      mode: 'wrong-questions',
      subject,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
    return true;
  },

  startWrongQuestionPracticeByIds: async (recordIds, subject) => {
    if (recordIds.length === 0) return false;
    const currentUserId = getUserId();
    const records = await db.practiceRecords.bulkGet(recordIds);
    // 仅保留本人记录：防御上游污染（如历史离线队列跨账号条目生成的补弱计划）
    const validRecords = records.filter(
      (r): r is PracticeRecord => !!r && r.userId === currentUserId,
    );
    if (validRecords.length === 0) return false;

    const seen = new Set<string>();
    const questions: PracticeQuestion[] = [];
    // 按题目ID排序：同试卷/章节的题聚集，题号递增
    validRecords.sort((a, b) => a.questionId.localeCompare(b.questionId));
    for (const record of validRecords) {
      if (seen.has(record.questionId)) continue;
      seen.add(record.questionId);
      const q = getQuestionById(record.questionId);
      if (q) questions.push(q);
    }

    if (questions.length === 0) return false;
    const firstRecordSubject = validRecords[0]?.subject;
    const resolvedSubject = subject || firstRecordSubject || '';
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(resolvedSubject);
    set({
      mode: 'wrong-questions',
      subject: resolvedSubject,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
    return true;
  },

  startWeakSpotPractice: async (subject) => {
    const plans = useWrongNoteStore.getState().getPlansBySubject(subject);
    if (plans.length === 0) return;

    // Phase priority: earlier phases need more practice
    const PHASE_PRIORITY: Record<string, number> = {
      detected: 5, learning: 4, practicing: 3, reviewing: 2, mastered: 1,
    };

    // Collect questions with plan metadata for scoring
    const questionMap = new Map<string, { q: PracticeQuestion; score: number }>();
    const seen = new Set<string>();

    for (const plan of plans) {
      const phaseWeight = PHASE_PRIORITY[plan.phase] ?? 3;
      const masteryWeight = (100 - plan.mastery) / 100; // lower mastery → higher priority
      const wrongWeight = Math.min(plan.consecutiveWrong / 5, 1); // cap at 5
      const baseScore = phaseWeight * 0.4 + masteryWeight * 0.4 + wrongWeight * 0.2;

      for (const recordId of plan.recordIds) {
        if (seen.has(recordId)) continue;
        seen.add(recordId);
        const record = await db.practiceRecords.get(recordId);
        // 记录归属校验：计划可能因历史数据污染含他人 recordIds，不得加载他人错题
        if (record && record.userId === getUserId()) {
          const q = getQuestionById(record.questionId);
          if (q) {
            const existing = questionMap.get(q.id);
            // If question appears in multiple plans, take the highest score
            if (!existing || baseScore > existing.score) {
              questionMap.set(q.id, { q, score: baseScore });
            }
          }
        }
      }
    }

    if (questionMap.size === 0) return;

    // Sort by score descending (highest priority first)
    const sorted = [...questionMap.values()].sort((a, b) => b.score - a.score);
    const questions = sorted.map(item => item.q);

    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    set({
      mode: 'weak-spot',
      subject,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
  },

  startKnowledgePointPractice: async (subject, questionIds) => {
    if (questionIds.length === 0) return;
    const questions: PracticeQuestion[] = [];
    for (const id of questionIds) {
      const q = getQuestionById(id);
      if (q) questions.push(q);
    }
    if (questions.length === 0) return;
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    set({
      mode: 'weak-spot',
      subject,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
  },

  startBookmarkedPractice: async (subject) => {
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    const allMarkedIds = new Set([...bookmarkedIds, ...markedIds]);

    const questions: PracticeQuestion[] = [];
    for (const id of allMarkedIds) {
      const q = getQuestionById(id);
      if (q && (!subject || q.subject === subject)) {
        questions.push(q);
      }
    }

    if (questions.length === 0) return;
    const firstSubject = questions[0]?.subject;
    const resolvedSubject = subject || firstSubject || '';
    await useWrongNoteStore.getState().startSession(resolvedSubject);
    set({
      mode: 'wrong-questions',
      subject: resolvedSubject,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
  },

  restoreLastSession: async () => {
    const { lastSession } = get();
    if (!lastSession) return;
    // 考试模式快照不可恢复：计时器状态已丢失，且考试已提交入库
    if (lastSession.mode === 'exam') {
      try { localStorage.removeItem('daytrack-last-session'); } catch { /* ignore */ }
      set({ lastSession: null });
      return;
    }
    // 防御空题目快照导致白屏
    if (!lastSession.questions || lastSession.questions.length === 0) {
      try { localStorage.removeItem('daytrack-last-session'); } catch { /* ignore */ }
      set({ lastSession: null });
      return;
    }

    const answeredCount = Object.keys(lastSession.results).length;
    const currentIndex = Math.min(answeredCount, lastSession.questions.length - 1);

    // 恢复标记状态，避免缓存过期导致 toggleMark 误删收藏
    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');

    // 快照 results 为轻量条目（无 question 副本），从 questions 数组关联回原题
    const questionById = new Map(lastSession.questions.map(q => [q.id, q]));
    const restoredResults: Record<string, PracticeResult> = {};
    for (const [qid, lite] of Object.entries(lastSession.results)) {
      const question = questionById.get(lite.questionId || qid);
      if (!question) continue; // 题目缺失的条目丢弃，避免恢复出无题可渲染的结果
      restoredResults[qid] = {
        question,
        userAnswer: lite.userAnswer,
        isCorrect: lite.isCorrect,
        answeredAt: lite.answeredAt,
      };
    }

    set({
      mode: lastSession.mode as PracticeMode,
      subject: lastSession.subject,
      chapter: lastSession.chapter,
      questions: lastSession.questions,
      currentIndex,
      results: restoredResults,
      isFinished: false,
      currentQuestion: lastSession.questions[currentIndex] || null,
      examElapsed: lastSession.examElapsed,
      bookmarks: bookmarkedIds,
      markedQuestions: markedIds,
    });
  },

  clearLastSession: () => {
    localStorage.removeItem('daytrack-last-session');
    set({ lastSession: null });
  },

  submitAnswer: async (questionId, userAnswer, signals) => {
    if (get().results[questionId]) return;
    if (get().submittingAnswers.has(questionId)) return;

    set((state) => ({
      submittingAnswers: new Set([...state.submittingAnswers, questionId]),
    }));

    try {
      const { questions } = get();
      // 按 questionId 取题而非 currentIndex：提交前用户可能已切换题目，
      // 用旧索引会判错题（currentIndex 竞态）
      const question = questions.find(q => q.id === questionId);
      if (!question) return;
      if (get().results[questionId]) return;
      const isCorrect = checkAnswer(userAnswer, question);
      const isSubjective = ['essay', 'short-answer', 'translation', 'writing'].includes(question.type);
      const result: PracticeResult = { question, userAnswer, isCorrect: isSubjective ? false : isCorrect, answeredAt: Date.now() };

      useWrongNoteStore.getState().recordSessionAnswer(questionId, isSubjective ? false : isCorrect);

      const userId = getUserId();
      const now = Date.now();
      let adaptive = null as null | AdaptiveReviewResult;
      if (!isSubjective) {
        adaptive = await computeAdaptiveReviewForQuestion({
          userId,
          questionId: question.id,
          isCorrect,
          userAnswer,
          correctAnswer: question.answer,
          nodeId: question.nodeId,
          subject: question.subject,
          signals,
          now,
        });
      }

      const record: PracticeRecord = {
        id: safeId(), questionId: question.id, userId, userAnswer,
        correctAnswer: question.answer, isCorrect: isSubjective ? false : isCorrect, subject: question.subject, chapter: question.chapter,
        nodeId: question.nodeId, source: question.source, sourceLabel: question.sourceLabel,
        answeredAt: now, reviewedCount: 0, lastReviewedAt: now, syncStatus: 'pending',
        sm2EfFactor: adaptive?.sm2.efFactor, sm2Interval: adaptive?.sm2.interval,
        sm2Repetitions: adaptive?.sm2.repetitions, sm2LastQuality: adaptive?.sm2.lastQuality,
        nextReviewAt: adaptive?.sm2.nextReviewAt,
        qFactorBreakdown: adaptive?.recordFields.qFactorBreakdown,
        intervalBase: adaptive?.recordFields.intervalBase,
        intervalFinal: adaptive?.recordFields.intervalFinal,
        urgencyMultiplier: adaptive?.recordFields.urgencyMultiplier,
        errorCompression: adaptive?.recordFields.errorCompression,
        responseTimeMs: signals?.responseTimeMs,
        optionChangeCount: signals?.optionChangeCount,
        hesitationTimeMs: signals?.hesitationTimeMs,
        firstOption: signals?.firstOption,
      };
      result.recordId = record.id;
      await db.practiceRecords.add(record);

      if (!isSubjective && isCorrect) {
        const priorWrongRecords = await db.practiceRecords
          .where('questionId').equals(question.id)
          .and(r => r.userId === getUserId() && !r.isCorrect && r.id !== record.id)
          .toArray();
        const priorWrongIds = new Set(priorWrongRecords.map(r => r.id));
        const plans = useWrongNoteStore.getState().plans;
        for (const plan of plans) {
          if (plan.recordIds.some(rid => priorWrongIds.has(rid))) {
            useWrongNoteStore.getState().processCorrectAnswer(
              plan.subject, plan.knowledgePoint, plan.errorCategory
            );
          }
        }
      } else if (!isSubjective && isChoiceLike(question)) {
        useWrongNoteStore.getState().processWrongAnswer(record).catch(err => {
          console.error('[processWrongAnswer] async diagnosis failed:', err);
        });
      }

      // outbox 模式:practiceSync 统一分批上报,幂等且失败自动重试
      void flushPendingSync();

      const isExamMode = get().mode === 'exam';
      set((state) => {
        if (state.results[questionId]) return {};
        return {
          results: { ...state.results, [questionId]: result },
          flowPhase: (isSubjective && !isExamMode) ? 'reviewing' : 'submitted',
          lastSubmitCorrect: isExamMode ? null : (isSubjective ? null : isCorrect),
        };
      });
    } catch (err) {
      console.error('[submitAnswer] failed:', err);
      toast.error('答题记录保存失败，请重试');
    } finally {
      // 必须无条件清理：本函数在 add 之后的任何路径（提前 return/异常/正常
      // 完成）都可能退出，滞留的 id 会让 forceSubmit 的交卷等待永久挂起
      set((state) => ({
        submittingAnswers: new Set([...state.submittingAnswers].filter(id => id !== questionId)),
      }));
    }
  },

  advanceToReviewing: () => {
    set({ flowPhase: 'reviewing' });
  },

  nextQuestion: () => {
    const { questions, currentIndex } = get();
    const nextIndex = currentIndex + 1;
    if (nextIndex < questions.length) {
      set({ currentIndex: nextIndex, currentQuestion: questions[nextIndex], flowPhase: 'idle', lastSubmitCorrect: null });
    } else {
      // 最后一题完成统一走 finishPractice 结算：直接置 isFinished 会绕过
      // recordMockExamScore 落库、章节完成标记、计时器清理——考试模式"下一题"
      // 在末题是常驻按钮，走原路径成绩直接丢失且定时器继续空转
      get().finishPractice();
    }
  },

  prevQuestion: () => {
    const { currentIndex, questions } = get();
    if (currentIndex > 0) {
      const prevIndex = currentIndex - 1;
      set({ currentIndex: prevIndex, currentQuestion: questions[prevIndex] });
    }
  },

  finishPractice: () => {
    // 幂等守卫：自动跳转定时器与手动"下一题/查看结果"可能先后触发结算，
    // recordMockExamScore 每次调用都会追加一条历史成绩，重复结算产生脏数据
    if (get().isFinished) return;
    const { mode, subject, chapter, results, questions, examElapsed } = get();
    useWrongNoteStore.getState().endSession();

    if (mode === 'chapter' && subject && chapter) {
      const answeredCount = Object.keys(results).length;
      if (answeredCount === questions.length) {
        useStudyProgressStore.getState().markChapterCompleted(subject, chapter);
      }
    }

    if (mode === 'exam' && subject) {
      // 简答题按得分率折算"对题数"，避免简答题全部算错导致模考成绩失真
      const correct = Object.values(results).reduce((sum, r) => {
        if (r.isCorrect) return sum + 1;
        if (r.score !== undefined && r.maxScore && r.maxScore > 0) {
          return sum + (r.score / r.maxScore);
        }
        return sum;
      }, 0);
      useStudyProgressStore.getState().recordMockExamScore(subject, correct, questions.length);
    }

    const timerInterval = get().timerInterval;
    if (timerInterval) {
      clearInterval(timerInterval);
      set({ timerInterval: null });
    }

    // 保存结果快照，离开页面后可恢复
    // 考试模式不保存快照：考试已提交入库，且计时器状态无法安全恢复
    // 全部答完不保存快照：练习已完成，断点续练卡片不应出现
    const answeredCount = Object.keys(results).length;
    const isCompleted = answeredCount >= questions.length;
    if (mode !== 'exam' && !isCompleted) {
      // 快照瘦身：results 不内嵌完整 question（题目已在 questions 数组中），
      // 避免同一题目双份存储导致大题库快照超出 localStorage 配额被静默丢弃
      const liteResults: LastSessionSnapshot['results'] = {};
      for (const [qid, r] of Object.entries(results)) {
        liteResults[qid] = { questionId: qid, userAnswer: r.userAnswer, isCorrect: r.isCorrect, answeredAt: r.answeredAt };
      }
      const snapshot: LastSessionSnapshot = {
        mode, subject, chapter, questions, results: liteResults,
        finishedAt: Date.now(),
        examElapsed,
      };
      try { localStorage.setItem('daytrack-last-session', JSON.stringify(snapshot)); } catch { /* ignore storage errors */ }
      set({ isFinished: true, currentQuestion: null, lastSession: snapshot });
    } else {
      try { localStorage.removeItem('daytrack-last-session'); } catch { /* ignore */ }
      set({ isFinished: true, currentQuestion: null, lastSession: null });
    }
  },

  forceSubmit: async () => {
    // 幂等守卫：防止计时器到期与手动交卷并发导致重复写入 PracticeRecord
    if (get().isSubmitting) return;
    set({ isSubmitting: true });
    try {
      const timerInterval = get().timerInterval;
      if (timerInterval) {
        clearInterval(timerInterval);
        set({ timerInterval: null });
      }

      const { questions } = get();
      const userId = getUserId();
      const newRecords: PracticeRecord[] = [];
      const ts = Date.now();

      for (const q of questions) {
        // 实时判定未作答：交卷循环是异步的（每题 SM-2 计算各 await 一次），
        // 用交卷起始时刻的 results 快照会漏掉循环期间用户的新提交，
        // 导致同题重复记录并把真实作答覆盖成 "(未作答)"
        if (get().results[q.id]) continue;

        const isCorrect = false;
        const isSubjective = ['essay', 'short-answer', 'translation', 'writing'].includes(q.type);
        if (!isSubjective) {
          const adaptive = await computeAdaptiveReviewForQuestion({
            userId,
            questionId: q.id,
            isCorrect: false,
            userAnswer: '(未作答)',
            correctAnswer: q.answer,
            nodeId: q.nodeId,
            subject: q.subject,
            now: ts,
          });
          // 等待 SM-2 计算期间用户可能已完成提交，以 store 最新结果作最终裁决
          if (get().results[q.id]) continue;
          const record: PracticeRecord = {
            id: safeId(), questionId: q.id, userId, userAnswer: '(未作答)',
            correctAnswer: q.answer, isCorrect, subject: q.subject, chapter: q.chapter,
            nodeId: q.nodeId, source: q.source, sourceLabel: q.sourceLabel,
            answeredAt: ts, reviewedCount: 0, lastReviewedAt: ts, syncStatus: 'pending',
            sm2EfFactor: adaptive.sm2.efFactor, sm2Interval: adaptive.sm2.interval,
            sm2Repetitions: adaptive.sm2.repetitions, sm2LastQuality: adaptive.sm2.lastQuality,
            nextReviewAt: adaptive.sm2.nextReviewAt,
            qFactorBreakdown: adaptive.recordFields.qFactorBreakdown,
            intervalBase: adaptive.recordFields.intervalBase,
            intervalFinal: adaptive.recordFields.intervalFinal,
            urgencyMultiplier: adaptive.recordFields.urgencyMultiplier,
            errorCompression: adaptive.recordFields.errorCompression,
          };
          newRecords.push(record);
        } else {
          const record: PracticeRecord = {
            id: safeId(), questionId: q.id, userId, userAnswer: '(未作答)',
            correctAnswer: q.answer, isCorrect, subject: q.subject, chapter: q.chapter,
            nodeId: q.nodeId, source: q.source, sourceLabel: q.sourceLabel,
            answeredAt: ts, reviewedCount: 0, lastReviewedAt: ts, syncStatus: 'pending',
          };
          newRecords.push(record);
        }
      }

      // 在途作答收尾等待：submitAnswer 的 results 写入在其 await 链末尾
      // （db.add 之后），交卷终筛的瞬时判定仍可能与在途提交交错（真实作答
      // 晚于终筛落库 → 同题出现 "(未作答)" + 真实作答两条记录）。必须先等
      // submittingAnswers 清空，保证真实作答及其落库先于占位记录写入。
      await new Promise<void>((resolve) => {
        const check = () => {
          if (get().submittingAnswers.size === 0) {
            unsubscribe();
            resolve();
          }
        };
        const unsubscribe = usePracticeStore.subscribe(check);
        check();
      });

      const questionById = new Map(questions.map(q => [q.id, q]));
      if (newRecords.length > 0) {
        // 批量落库前终筛：收尾等待后仍无作答的题才写 "(未作答)" 记录
        const finalRecords = newRecords.filter(r => !get().results[r.questionId]);
        if (finalRecords.length > 0) {
          // 先同步预写占位结果：bulkAdd 期间新到的提交会被 results 守卫驳回，
          // 关闭"终筛 → 落库 → 结算写结果"之间最后一处并发窗口（重复记录）
          set((state) => {
            const next = { ...state.results };
            for (const r of finalRecords) {
              const q = questionById.get(r.questionId);
              if (!next[r.questionId] && q) {
                next[r.questionId] = { question: q, userAnswer: '(未作答)', isCorrect: false, answeredAt: ts };
              }
            }
            return { results: next };
          });
          try {
            await db.practiceRecords.bulkAdd(finalRecords);
          } catch (err) {
            // 落库失败回滚预写占位：否则 results 守卫会把题目误判为已答，用户无法重试作答
            const rollbackIds = new Set(finalRecords.map(r => r.questionId));
            set((state) => {
              const next = { ...state.results };
              for (const qid of rollbackIds) {
                const cur = next[qid];
                if (cur && cur.userAnswer === '(未作答)') delete next[qid];
              }
              return { results: next };
            });
            throw err;
          }
          void flushPendingSync();
          // 客观题错因诊断在落库成功后统一执行（避免对终筛丢弃的记录误诊断）
          const isSubjectiveType = (type: string) =>
            ['essay', 'short-answer', 'translation', 'writing'].includes(type);
          for (const record of finalRecords) {
            const q = questionById.get(record.questionId);
            if (!q || isSubjectiveType(q.type)) continue;
            useWrongNoteStore.getState().processWrongAnswer(record).catch(err => {
              console.error('[processWrongAnswer] async diagnosis failed:', err);
            });
          }
        }
      }

      // 结算前统一补占位结果：未答题在结果页/成绩统计中按 "(未作答)" 计。
      // 预写已覆盖 finalRecords，此处幂等兜底只补空缺，不与并发提交相互覆盖
      set((state) => {
        const next = { ...state.results };
        for (const q of questions) {
          if (!next[q.id]) next[q.id] = { question: q, userAnswer: '(未作答)', isCorrect: false, answeredAt: ts };
        }
        return { results: next };
      });

      get().finishPractice();
    } catch (err) {
      console.error('[forceSubmit] failed:', err);
      toast.error('强制作答保存失败，请重试');
    } finally {
      set({ isSubmitting: false });
    }
  },

  reset: () => {
    useWrongNoteStore.getState().endSession();
    const timerInterval = get().timerInterval;
    if (timerInterval) {
      clearInterval(timerInterval);
      set({ timerInterval: null });
    }
    set({
      mode: null, subject: null, chapter: null, questions: [], currentIndex: 0,
      results: {}, isFinished: false, currentQuestion: null,
      examTimeLimit: 180, examStartTime: null, examElapsed: 0,
      bookmarks: new Set<string>(), markedQuestions: new Set<string>(),
      flowPhase: 'idle', lastSubmitCorrect: null,
      submittingAnswers: new Set<string>(),
    });
  },

  tickTimer: () => {
    const { examStartTime, examTimeLimit } = get();
    if (!examStartTime) return;
    const elapsed = Math.floor((Date.now() - examStartTime) / 1000);
    set({ examElapsed: elapsed });
    if (elapsed >= examTimeLimit * 60) {
      get().forceSubmit();
    }
  },
}));
