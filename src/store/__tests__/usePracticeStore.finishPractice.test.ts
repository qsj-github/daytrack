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

// 模块级 spy，确保多次 getState() 返回同一对象引用
const wrongNoteSpies = {
  startSession: vi.fn().mockResolvedValue(undefined),
  endSession: vi.fn(),
  recordSessionAnswer: vi.fn(),
  processWrongAnswer: vi.fn(),
  processCorrectAnswer: vi.fn(),
  plans: [] as unknown[],
};

vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: {
    getState: () => wrongNoteSpies,
  },
}));

// 模块级 spy，确保多次 getState() 返回同一对象引用，便于断言
const studyProgressSpies = {
  recordPractice: vi.fn(),
  recordMockExamScore: vi.fn(),
  markChapterCompleted: vi.fn(),
};

vi.mock('@/store/useStudyProgressStore', () => ({
  useStudyProgressStore: {
    getState: () => studyProgressSpies,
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

// ═══════════════════════════════════════════════
// finishPractice 实际调用测试 — 验证完整执行路径
// （不只是 reduce 逻辑，而是真实调用 finishPractice 后的状态与副作用）
// ═══════════════════════════════════════════════

describe('finishPractice - 实际调用（含副作用）', () => {
  const makeQ = (id: string, type: string, answer = 'A'): PracticeQuestion =>
    ({ id, type, answer, subject: '408', source: 'exam', difficulty: 'medium' } as unknown as PracticeQuestion);

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('exam 模式：选择题对 + 简答题折算 → recordMockExamScore 收到正确对题数', async () => {
    const questions = [makeQ('q1', 'choice'), makeQ('q2', 'essay')];
    usePracticeStore.setState({
      results: {
        q1: {
          question: questions[0],
          userAnswer: 'A',
          isCorrect: true,
          answeredAt: Date.now(),
        },
        q2: {
          question: questions[1],
          userAnswer: '我的答案',
          isCorrect: false,
          score: 9,
          maxScore: 13,
          answeredAt: Date.now(),
        },
      },
      questions,
      mode: 'exam',
      subject: '408',
      isFinished: false,
      examElapsed: 600,
    });

    await usePracticeStore.getState().finishPractice();

    const expectedCorrect = 1 + 9 / 13;
    expect(studyProgressSpies.recordMockExamScore).toHaveBeenCalledWith(
      '408',
      expectedCorrect,
      2,
    );
    // exam 模式不保存断点续练快照
    expect(usePracticeStore.getState().isFinished).toBe(true);
    expect(usePracticeStore.getState().lastSession).toBeNull();
    expect(wrongNoteSpies.endSession).toHaveBeenCalled();
  });

  it('exam 模式：全部简答题未评分（无 score）→ correct=0，不抛异常', async () => {
    const questions = [makeQ('q1', 'essay'), makeQ('q2', 'essay')];
    usePracticeStore.setState({
      results: {
        q1: { question: questions[0], userAnswer: 'a', isCorrect: false, answeredAt: 1 },
        q2: { question: questions[1], userAnswer: 'b', isCorrect: false, answeredAt: 2 },
      },
      questions,
      mode: 'exam',
      subject: '408',
      isFinished: false,
    });

    await usePracticeStore.getState().finishPractice();

    expect(studyProgressSpies.recordMockExamScore).toHaveBeenCalledWith('408', 0, 2);
  });

  it('chapter 模式：全部答完 → 触发 markChapterCompleted，不调 recordMockExamScore', async () => {
    const questions = [makeQ('q1', 'choice'), makeQ('q2', 'choice')];
    usePracticeStore.setState({
      results: {
        q1: { question: questions[0], userAnswer: 'A', isCorrect: true, answeredAt: 1 },
        q2: { question: questions[1], userAnswer: 'B', isCorrect: false, answeredAt: 2 },
      },
      questions,
      mode: 'chapter',
      subject: '408',
      chapter: '进程管理',
      isFinished: false,
    });

    await usePracticeStore.getState().finishPractice();

    expect(studyProgressSpies.markChapterCompleted).toHaveBeenCalledWith('408', '进程管理');
    expect(studyProgressSpies.recordMockExamScore).not.toHaveBeenCalled();
  });

  it('chapter 模式：未答完 → 不触发 markChapterCompleted', async () => {
    const questions = [makeQ('q1', 'choice'), makeQ('q2', 'choice')];
    usePracticeStore.setState({
      results: {
        q1: { question: questions[0], userAnswer: 'A', isCorrect: true, answeredAt: 1 },
        // q2 未答
      },
      questions,
      mode: 'chapter',
      subject: '408',
      chapter: '进程管理',
      isFinished: false,
    });

    await usePracticeStore.getState().finishPractice();

    expect(studyProgressSpies.markChapterCompleted).not.toHaveBeenCalled();
  });
});
