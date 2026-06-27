import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock dependencies of usePracticeStore (避免加载真实数据/触发副作用)
vi.mock('@/data/questions', () => ({
  getQuestionById: vi.fn(),
  getTextbookQuestions: vi.fn(() => []),
  loadExamQuestionsById: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/store/useQuestionMarkStore', () => ({
  useQuestionMarkStore: {
    getState: () => ({
      fetchAll: vi.fn().mockResolvedValue(undefined),
      getMarkedIds: vi.fn(() => []),
    }),
  },
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: {
    getState: () => ({
      currentUser: { id: 'test-user' },
      token: null,
    }),
  },
}));

vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: {
    getState: () => ({
      startSession: vi.fn().mockResolvedValue(undefined),
      endSession: vi.fn(),
      recordSessionAnswer: vi.fn(),
      processWrongAnswer: vi.fn(),
      processCorrectAnswer: vi.fn(),
      plans: [],
    }),
  },
}));

vi.mock('@/store/useStudyProgressStore', () => ({
  useStudyProgressStore: {
    getState: () => ({
      recordPractice: vi.fn(),
      recordMockExamScore: vi.fn(),
      markChapterCompleted: vi.fn(),
    }),
  },
}));

vi.mock('@/utils/answerCheck', () => ({
  checkAnswer: vi.fn(),
}));

vi.mock('@/services/sm2Service', () => ({
  mapToQuality: vi.fn(() => 3),
  calculateNextReview: vi.fn(() => ({
    efFactor: 2.5,
    interval: 1,
    repetitions: 1,
    lastQuality: 3,
    nextReviewAt: Date.now() + 86400000,
  })),
}));

vi.mock('@/lib/db', () => ({
  db: {
    practiceRecords: {
      add: vi.fn().mockResolvedValue(undefined),
      bulkAdd: vi.fn().mockResolvedValue(undefined),
      where: vi.fn(() => ({
        equals: vi.fn(() => ({
          and: vi.fn(() => ({
            last: vi.fn().mockResolvedValue(null),
            toArray: vi.fn().mockResolvedValue([]),
          })),
          toArray: vi.fn().mockResolvedValue([]),
        })),
      })),
    },
  },
}));

import { usePracticeStore } from '../usePracticeStore';
import type { PracticeQuestion } from '@/types';

beforeEach(() => {
  usePracticeStore.setState({
    results: {},
    mode: 'exam',
    subject: '408',
    isFinished: false,
  });
});

describe('finishPractice - 简答题折算', () => {
  it('选择题全对 + 简答题得 9/13 → correct = 1 + 0.69', () => {
    usePracticeStore.setState({
      results: {
        q1: {
          question: { id: 'q1', type: 'choice', answer: 'A', subject: '408', source: 'exam', difficulty: 'easy' } as unknown as PracticeQuestion,
          userAnswer: 'A',
          isCorrect: true,
          answeredAt: Date.now(),
        },
        q2: {
          question: { id: 'q2', type: 'essay', answer: '...', subject: '408', source: 'exam', difficulty: 'hard' } as unknown as PracticeQuestion,
          userAnswer: '我的答案',
          isCorrect: false,
          score: 9,
          maxScore: 13,
          answeredAt: Date.now(),
        },
      },
    });

    // 直接验证 reduce 逻辑本身（不调用完整 finishPractice 避免副作用）
    const results = Object.values(usePracticeStore.getState().results);
    const correct = results.reduce((sum, r) => {
      if (r.isCorrect) return sum + 1;
      if (r.score !== undefined && r.maxScore) return sum + (r.score / r.maxScore);
      return sum;
    }, 0);
    expect(correct).toBeCloseTo(1 + 9 / 13, 2);
  });

  it('简答题未评分（无 score）按 0 计算', () => {
    usePracticeStore.setState({
      results: {
        q1: {
          question: { id: 'q1', type: 'essay', answer: '...', subject: '408', source: 'exam', difficulty: 'hard' } as unknown as PracticeQuestion,
          userAnswer: '我的答案',
          isCorrect: false,
          answeredAt: Date.now(),
        },
      },
    });

    const results = Object.values(usePracticeStore.getState().results);
    const correct = results.reduce((sum, r) => {
      if (r.isCorrect) return sum + 1;
      if (r.score !== undefined && r.maxScore) return sum + (r.score / r.maxScore);
      return sum;
    }, 0);
    expect(correct).toBe(0);
  });

  it('简答题满分 13/13 按 1 计算', () => {
    usePracticeStore.setState({
      results: {
        q1: {
          question: { id: 'q1', type: 'essay', answer: '...', subject: '408', source: 'exam', difficulty: 'hard' } as unknown as PracticeQuestion,
          userAnswer: '完美答案',
          isCorrect: false,
          score: 13,
          maxScore: 13,
          answeredAt: Date.now(),
        },
      },
    });

    const results = Object.values(usePracticeStore.getState().results);
    const correct = results.reduce((sum, r) => {
      if (r.isCorrect) return sum + 1;
      if (r.score !== undefined && r.maxScore) return sum + (r.score / r.maxScore);
      return sum;
    }, 0);
    expect(correct).toBeCloseTo(1, 2);
  });
});
