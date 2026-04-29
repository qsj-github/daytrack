import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { useSettingsStore } from './useSettingsStore';
import { retrieveContext } from '../services/rag';
import { generatePracticeQuestions } from '../services/ai';
import type { PracticeQuestion, PracticeRecord } from '../types';

type PracticeMode = 'ai' | null;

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
  isGenerating: boolean;
  generateError: string | null;

  currentQuestion: PracticeQuestion | null;

  generateAIQuestions: (query: string, subject?: string) => Promise<void>;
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
  isGenerating: false,
  generateError: null,
  currentQuestion: null,

  generateAIQuestions: async (query, subject) => {
    const settings = useSettingsStore.getState().settings;
    if (!settings?.aiApiKey) {
      set({ generateError: '请先在设置中配置 AI API Key' });
      return;
    }

    set({ isGenerating: true, generateError: null, questions: [], results: {}, currentIndex: 0, isFinished: false, mode: 'ai' });

    try {
      // 1. RAG 检索相关上下文
      const sources = await retrieveContext(query, settings, 5);

      if (sources.length === 0) {
        set({ generateError: '未找到相关教材内容，请先导入教材', isGenerating: false });
        return;
      }

      // 2. 从上下文中提取内容片段
      const contextContent = sources.map(s => s.excerpt).join('\n\n');

      // 3. AI 基于上下文生成题目
      const questions = await generatePracticeQuestions(contextContent, settings, '考研知识点', 5);

      if (questions.length === 0) {
        set({ generateError: 'AI 出题失败，请重试', isGenerating: false });
        return;
      }

      // 4. 为题目填充来源信息
      const enrichedQuestions: PracticeQuestion[] = questions.map((q, idx) => ({
        ...q,
        source: 'ai' as const,
        sourceLabel: sources.map(s => s.title).join('、'),
        subject: subject || 'general',
        difficulty: 'medium' as const,
      }));

      set({
        questions: enrichedQuestions,
        currentIndex: 0,
        currentQuestion: enrichedQuestions[0] || null,
        subject: subject || null,
        isGenerating: false,
        mode: 'ai',
      });
    } catch (err) {
      set({ generateError: `生成失败: ${err instanceof Error ? err.message : '未知错误'}`, isGenerating: false });
    }
  },

  submitAnswer: async (questionId, userAnswer) => {
    const { questions, currentIndex } = get();
    const question = questions[currentIndex];
    if (!question) return;

    const isCorrect = userAnswer === question.answer;
    const result: PracticeResult = {
      question,
      userAnswer,
      isCorrect,
      answeredAt: Date.now(),
    };

    const record: PracticeRecord = {
      id: crypto.randomUUID(),
      questionId: question.id,
      userId: getUserId(),
      userAnswer,
      correctAnswer: question.answer,
      isCorrect,
      subject: question.subject,
      chapter: question.chapter,
      nodeId: question.nodeId,
      source: question.source,
      sourceLabel: question.sourceLabel,
      answeredAt: Date.now(),
      reviewedCount: 0,
    };

    await db.practiceRecords.add(record);

    set((state) => ({
      results: { ...state.results, [questionId]: result },
    }));
  },

  nextQuestion: () => {
    const { questions, currentIndex } = get();
    const nextIndex = currentIndex + 1;
    if (nextIndex < questions.length) {
      set({ currentIndex: nextIndex, currentQuestion: questions[nextIndex] });
    } else {
      set({ isFinished: true, currentQuestion: null });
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
    set({ isFinished: true, currentQuestion: null });
  },

  reset: () => {
    set({
      mode: null,
      subject: null,
      chapter: null,
      questions: [],
      currentIndex: 0,
      results: {},
      isFinished: false,
      isGenerating: false,
      generateError: null,
      currentQuestion: null,
    });
  },
}));
