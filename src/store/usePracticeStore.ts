import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { api } from '../services/api';
import { useWeaknessStore } from './useWeaknessStore';
import type { PracticeQuestion, PracticeRecord } from '../types';
import { getTextbookQuestions, getExamQuestions } from '../data/questions';

type PracticeMode = 'chapter' | 'exam' | null;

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

  startChapterPractice: (subject: string, chapter: string) => Promise<void>;
  startExamPractice: (year: number) => void;
  submitAnswer: (questionId: string, userAnswer: string) => Promise<void>;
  nextQuestion: () => void;
  prevQuestion: () => void;
  finishPractice: () => void;
  reset: () => void;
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

  startChapterPractice: async (subject, chapter) => {
    const questions = getTextbookQuestions(subject, chapter);
    if (questions.length === 0) {
      return;
    }
    await useWeaknessStore.getState().startSession(subject);
    set({
      mode: 'chapter',
      subject,
      chapter,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
    });
  },

  startExamPractice: (year) => {
    const questions = getExamQuestions(year);
    if (questions.length === 0) {
      return;
    }
    set({
      mode: 'exam',
      subject: null,
      chapter: null,
      questions,
      currentIndex: 0,
      results: {},
      isFinished: false,
      currentQuestion: questions[0],
    });
  },

  submitAnswer: async (questionId, userAnswer) => {
    const { questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;
    const isCorrect = userAnswer === question.answer;
    const result: PracticeResult = { question, userAnswer, isCorrect, answeredAt: Date.now() };

    // 记录练习会话（用于动态难度调整）
    useWeaknessStore.getState().recordSessionAnswer(questionId, isCorrect);

    if (!isCorrect) {
      const record: PracticeRecord = {
        id: crypto.randomUUID(), questionId: question.id, userId: getUserId(), userAnswer,
        correctAnswer: question.answer, isCorrect, subject: question.subject, chapter: question.chapter,
        nodeId: question.nodeId, source: question.source, sourceLabel: question.sourceLabel,
        answeredAt: Date.now(), reviewedCount: 0,
      };
      await db.practiceRecords.add(record);

      // 无感化：自动触发错误基因分析 + 漏洞修复闭环
      useWeaknessStore.getState().processWrongAnswer(record);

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
    useWeaknessStore.getState().endSession();
    set({ isFinished: true, currentQuestion: null });
  },

  reset: () => {
    useWeaknessStore.getState().endSession();
    set({
      mode: null, subject: null, chapter: null, questions: [], currentIndex: 0,
      results: {}, isFinished: false, currentQuestion: null,
    });
  },
}));
