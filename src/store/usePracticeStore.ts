import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { api } from '../services/api';
import { useWrongNoteStore } from './useWrongNoteStore';
import { useStudyProgressStore } from './useStudyProgressStore';
import { useQuestionMarkStore } from './useQuestionMarkStore';
import type { PracticeQuestion, PracticeRecord, LastSessionSnapshot } from '../types';
import { getTextbookQuestions, getQuestionById, loadExamQuestionsById } from '../data/questions';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { mapToQuality, calculateNextReview } from '@/services/sm2Service';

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
  submitAnswer: (questionId: string, userAnswer: string) => Promise<void>;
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

    const shuffled = [...chapterQuestions].sort(() => Math.random() - 0.5);

    if (get().timerInterval) {
      clearInterval(get().timerInterval!);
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

    if (get().timerInterval) {
      clearInterval(get().timerInterval!);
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
    const records = await db.practiceRecords.bulkGet(recordIds);
    const validRecords = records.filter((r): r is PracticeRecord => !!r);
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
    const resolvedSubject = subject || validRecords[0].subject || '';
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
        if (record) {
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
    await useWrongNoteStore.getState().startSession(subject || questions[0].subject);
    set({
      mode: 'wrong-questions',
      subject: subject || questions[0].subject,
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

    set({
      mode: lastSession.mode as PracticeMode,
      subject: lastSession.subject,
      chapter: lastSession.chapter,
      questions: lastSession.questions,
      currentIndex,
      results: lastSession.results,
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

  submitAnswer: async (questionId, userAnswer) => {
    if (get().results[questionId]) return;
    const { questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;
    const isCorrect = checkAnswer(userAnswer, question);
    const result: PracticeResult = { question, userAnswer, isCorrect, answeredAt: Date.now() };

    useWrongNoteStore.getState().recordSessionAnswer(questionId, isCorrect);

    // SM-2: 查找该题已有进度，计算下次复习
    const userId = getUserId();
    const existingSM2 = await db.practiceRecords
      .where('questionId').equals(question.id)
      .and(r => r.userId === userId && r.sm2EfFactor != null)
      .last();
    const currentSM2 = existingSM2?.sm2EfFactor != null
      ? {
          questionId: question.id,
          efFactor: existingSM2.sm2EfFactor!,
          interval: existingSM2.sm2Interval ?? 1,
          repetitions: existingSM2.sm2Repetitions ?? 0,
          nextReviewAt: existingSM2.nextReviewAt ?? Date.now(),
          lastReviewAt: existingSM2.lastReviewedAt ?? existingSM2.answeredAt,
          lastQuality: (existingSM2.sm2LastQuality ?? 3) as import('@/types').SM2Quality,
        }
      : null;
    const quality = mapToQuality(isCorrect, userAnswer, question.answer);
    const sm2 = calculateNextReview(currentSM2, question.id, quality);

    // 始终入库——正确和错误答案都保存，确保完整学习历史和 SM-2 调度
    const record: PracticeRecord = {
      id: crypto.randomUUID(), questionId: question.id, userId, userAnswer,
      correctAnswer: question.answer, isCorrect, subject: question.subject, chapter: question.chapter,
      nodeId: question.nodeId, source: question.source, sourceLabel: question.sourceLabel,
      answeredAt: Date.now(), reviewedCount: 0,
      sm2EfFactor: sm2.efFactor, sm2Interval: sm2.interval,
      sm2Repetitions: sm2.repetitions, sm2LastQuality: sm2.lastQuality,
      nextReviewAt: sm2.nextReviewAt,
    };
    result.recordId = record.id;
    await db.practiceRecords.add(record);

    if (isCorrect) {
      // 查找该题曾经的错题记录，关联补弱计划并推进阶段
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
    } else if (isChoiceLike(question)) {
      // 选择/判断/填空类：isCorrect=false 是真错，立即入库错题本
      useWrongNoteStore.getState().processWrongAnswer(record);
    }
    // 简答题（essay/translation/writing 等）：isCorrect=false 仅表示"未评分"，
    // 不立即入错题本，等 useScoringStore.scoreEssay 评分后根据得分率决定

    const { token } = useAuthStore.getState();
    if (token) {
      api.post('/api/sync/practice', { records: [record] }).catch(() => {});
    }

    const isExamMode = get().mode === 'exam';
    set((state) => ({
      results: { ...state.results, [questionId]: result },
      flowPhase: 'submitted',
      lastSubmitCorrect: isExamMode ? null : isCorrect,
    }));
  },

  advanceToReviewing: () => {
    set({ flowPhase: 'reviewing' });
  },

  nextQuestion: () => {
    const { questions, currentIndex } = get();
    const nextIndex = currentIndex + 1;
    if (nextIndex < questions.length) set({ currentIndex: nextIndex, currentQuestion: questions[nextIndex], flowPhase: 'idle', lastSubmitCorrect: null });
    else set({ isFinished: true, currentQuestion: null, flowPhase: 'idle', lastSubmitCorrect: null });
  },

  prevQuestion: () => {
    const { currentIndex, questions } = get();
    if (currentIndex > 0) {
      const prevIndex = currentIndex - 1;
      set({ currentIndex: prevIndex, currentQuestion: questions[prevIndex] });
    }
  },

  finishPractice: () => {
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

    if (get().timerInterval) {
      clearInterval(get().timerInterval!);
      set({ timerInterval: null });
    }

    // 保存结果快照，离开页面后可恢复
    // 考试模式不保存快照：考试已提交入库，且计时器状态无法安全恢复
    // 全部答完不保存快照：练习已完成，断点续练卡片不应出现
    const answeredCount = Object.keys(results).length;
    const isCompleted = answeredCount >= questions.length;
    if (mode !== 'exam' && !isCompleted) {
      const snapshot: LastSessionSnapshot = {
        mode, subject, chapter, questions, results,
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
    if (get().timerInterval) {
      clearInterval(get().timerInterval!);
      set({ timerInterval: null });
    }

    const { results, questions } = get();
    const userId = getUserId();
    const newRecords: PracticeRecord[] = [];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!results[q.id]) {
        const isCorrect = false;
        const result: PracticeResult = { question: q, userAnswer: '(未作答)', isCorrect, answeredAt: Date.now() };
        set((state) => ({ results: { ...state.results, [q.id]: result } }));

        // SM-2: 未答题 = quality 1
        const existingSM2 = await db.practiceRecords
          .where('questionId').equals(q.id)
          .and(r => r.userId === userId && r.sm2EfFactor != null)
          .last();
        const currentSM2 = existingSM2?.sm2EfFactor != null
          ? {
              questionId: q.id,
              efFactor: existingSM2.sm2EfFactor!,
              interval: existingSM2.sm2Interval ?? 1,
              repetitions: existingSM2.sm2Repetitions ?? 0,
              nextReviewAt: existingSM2.nextReviewAt ?? Date.now(),
              lastReviewAt: existingSM2.lastReviewedAt ?? existingSM2.answeredAt,
              lastQuality: (existingSM2.sm2LastQuality ?? 3) as import('@/types').SM2Quality,
            }
          : null;
        const sm2 = calculateNextReview(currentSM2, q.id, 1);

        const record: PracticeRecord = {
          id: crypto.randomUUID(), questionId: q.id, userId, userAnswer: '(未作答)',
          correctAnswer: q.answer, isCorrect, subject: q.subject, chapter: q.chapter,
          nodeId: q.nodeId, source: q.source, sourceLabel: q.sourceLabel,
          answeredAt: Date.now(), reviewedCount: 0,
          sm2EfFactor: sm2.efFactor, sm2Interval: sm2.interval,
          sm2Repetitions: sm2.repetitions, sm2LastQuality: sm2.lastQuality,
          nextReviewAt: sm2.nextReviewAt,
        };
        newRecords.push(record);
        useWrongNoteStore.getState().processWrongAnswer(record);
      }
    }

    if (newRecords.length > 0) {
      await db.practiceRecords.bulkAdd(newRecords);
      const { token } = useAuthStore.getState();
      if (token) {
        api.post('/api/sync/practice', { records: newRecords }).catch(() => {});
      }
    }

    get().finishPractice();
  },

  reset: () => {
    useWrongNoteStore.getState().endSession();
    if (get().timerInterval) {
      clearInterval(get().timerInterval!);
      set({ timerInterval: null });
    }
    set({
      mode: null, subject: null, chapter: null, questions: [], currentIndex: 0,
      results: {}, isFinished: false, currentQuestion: null,
      examTimeLimit: 180, examStartTime: null, examElapsed: 0,
      bookmarks: new Set<string>(), markedQuestions: new Set<string>(),
      flowPhase: 'idle', lastSubmitCorrect: null,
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
