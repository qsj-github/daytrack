import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { api } from '../services/api';
import { useWrongNoteStore } from './useWrongNoteStore';
import { useStudyProgressStore } from './useStudyProgressStore';
import { useQuestionMarkStore } from './useQuestionMarkStore';
import type { PracticeQuestion, PracticeRecord } from '../types';
import { getTextbookQuestions, getQuestionById } from '../data/questions';
import { checkAnswer } from '@/utils/answerCheck';

type PracticeMode = 'chapter' | 'exam' | 'wrong-questions' | 'weak-spot' | null;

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

  startChapterPractice: (subject: string, chapter: string) => Promise<void>;
  startExamPractice: (subject: string, timeLimitMinutes?: number) => Promise<void>;
  startWrongQuestionPractice: (subject: string) => Promise<void>;
  startWeakSpotPractice: (subject: string) => Promise<void>;
  submitAnswer: (questionId: string, userAnswer: string) => Promise<void>;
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

  goToQuestion: (index) => {
    const { questions } = get();
    if (index >= 0 && index < questions.length) {
      set({ currentIndex: index, currentQuestion: questions[index] });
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

    const questions: PracticeQuestion[] = [];
    const seen = new Set<string>();

    for (const plan of plans) {
      for (const recordId of plan.recordIds) {
        if (seen.has(recordId)) continue;
        seen.add(recordId);
        const record = await db.practiceRecords.get(recordId);
        if (record) {
          const q = getQuestionById(record.questionId);
          if (q) questions.push(q);
        }
      }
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

    set((state) => ({ results: { ...state.results, [questionId]: result } }));
  },

  nextQuestion: () => {
    const { questions, currentIndex } = get();
    const nextIndex = currentIndex + 1;
    if (nextIndex < questions.length) set({ currentIndex: nextIndex, currentQuestion: questions[nextIndex] });
    else set({ isFinished: true, currentQuestion: null });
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
