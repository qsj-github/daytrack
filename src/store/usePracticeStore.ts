import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { api } from '../services/api';
import { useWrongNoteStore } from './useWrongNoteStore';
import { useStudyProgressStore } from './useStudyProgressStore';
import { useQuestionMarkStore } from './useQuestionMarkStore';
import type { PracticeQuestion, PracticeRecord } from '../types';
import { getTextbookQuestions, getQuestionById, getExamQuestionsById, loadExamQuestionsById } from '../data/questions';
import { checkAnswer } from '@/utils/answerCheck';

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

  startChapterPractice: (subject: string, chapter: string) => Promise<void>;
  startExamPractice: (subject: string, timeLimitMinutes?: number) => Promise<void>;
  startExamPaperPractice: (examId: string, timeLimitMinutes?: number) => Promise<void>;
  startWrongQuestionPractice: (subject: string) => Promise<void>;
  startWeakSpotPractice: (subject: string) => Promise<void>;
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

let timerInterval: ReturnType<typeof setInterval> | null = null;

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
    if (questions.length === 0) return;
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
  },

  startExamPractice: async (subject, timeLimitMinutes = 180) => {
    const chapterQuestions = getTextbookQuestions(subject);
    if (chapterQuestions.length === 0) return;

    const shuffled = [...chapterQuestions].sort(() => Math.random() - 0.5);

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(subject);
    const now = Date.now();

    timerInterval = setInterval(() => {
      const { examStartTime: startTime, examTimeLimit: limit } = get();
      if (!startTime) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      set({ examElapsed: elapsed });
      if (elapsed >= limit * 60) {
        get().forceSubmit();
      }
    }, 1000);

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
    if (questions.length === 0) return;

    // 题型排序优先级：单选题 → 多选题 → 判断题 → 填空题 → 简答题 → 论述题
    const TYPE_ORDER: Record<string, number> = {
      'single-choice': 1, 'choice': 1,
      'multi-choice': 2,
      'judgment': 3,
      'fill-blank': 4,
      'short-answer': 5,
      'essay': 6,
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

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    await useQuestionMarkStore.getState().fetchAll();
    const bookmarkedIds = useQuestionMarkStore.getState().getMarkedIds('bookmark');
    const markedIds = useQuestionMarkStore.getState().getMarkedIds('marked');
    await useWrongNoteStore.getState().startSession(examId);
    const now = Date.now();

    timerInterval = setInterval(() => {
      const { examStartTime: startTime, examTimeLimit: limit } = get();
      if (!startTime) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      set({ examElapsed: elapsed });
      if (elapsed >= limit * 60) {
        get().forceSubmit();
      }
    }, 1000);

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
  },

  startWrongQuestionPractice: async (subject) => {
    const userId = getUserId();
    const records = await db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subject)
      .toArray();

    const seen = new Set<string>();
    const questions: PracticeQuestion[] = [];

    for (const record of records) {
      if (seen.has(record.questionId)) continue;
      seen.add(record.questionId);
      const q = getQuestionById(record.questionId);
      if (q) questions.push(q);
    }

    if (questions.length === 0) return;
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

  submitAnswer: async (questionId, userAnswer) => {
    const { questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;
    const isCorrect = checkAnswer(userAnswer, question);
    const result: PracticeResult = { question, userAnswer, isCorrect, answeredAt: Date.now() };

    useWrongNoteStore.getState().recordSessionAnswer(questionId, isCorrect);

    if (!isCorrect) {
      const record: PracticeRecord = {
        id: crypto.randomUUID(), questionId: question.id, userId: getUserId(), userAnswer,
        correctAnswer: question.answer, isCorrect, subject: question.subject, chapter: question.chapter,
        nodeId: question.nodeId, source: question.source, sourceLabel: question.sourceLabel,
        answeredAt: Date.now(), reviewedCount: 0,
      };
      await db.practiceRecords.add(record);
      useWrongNoteStore.getState().processWrongAnswer(record);

      const { token } = useAuthStore.getState();
      if (token) {
        api.post('/api/sync/practice', { records: [record] }).catch(() => {});
      }
    }

    const { mode } = get();
    if (mode === 'wrong-questions' || mode === 'weak-spot') {
      set((state) => ({
        results: { ...state.results, [questionId]: result },
        flowPhase: 'submitted',
        lastSubmitCorrect: isCorrect,
      }));
    } else {
      set((state) => ({ results: { ...state.results, [questionId]: result } }));
    }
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
    const { mode, subject, chapter, results, questions } = get();
    useWrongNoteStore.getState().endSession();

    if (mode === 'chapter' && subject && chapter) {
      const answeredCount = Object.keys(results).length;
      if (answeredCount === questions.length) {
        useStudyProgressStore.getState().markChapterCompleted(subject, chapter);
      }
    }

    if (mode === 'exam' && subject) {
      const correct = Object.values(results).filter((r) => r.isCorrect).length;
      useStudyProgressStore.getState().recordMockExamScore(subject, correct, questions.length);
    }

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    set({ isFinished: true, currentQuestion: null });
  },

  forceSubmit: async () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    const { results, questions } = get();
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!results[q.id]) {
        const isCorrect = false;
        const result: PracticeResult = { question: q, userAnswer: '(未作答)', isCorrect, answeredAt: Date.now() };
        set((state) => ({ results: { ...state.results, [q.id]: result } }));
      }
    }

    get().finishPractice();
  },

  reset: () => {
    useWrongNoteStore.getState().endSession();
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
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
