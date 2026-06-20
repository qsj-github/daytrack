import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the questions module before importing the store
vi.mock('@/data/questions', () => ({
  getQuestionById: vi.fn((id: string) => {
    const questions: Record<string, any> = {
      'q-1': { id: 'q-1', question: '什么是二叉树?', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'A', subject: '数据结构', chapter: '树' },
      'q-2': { id: 'q-2', question: '解释堆排序', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'B', subject: '数据结构', chapter: '排序' },
      'q-3': { id: 'q-3', question: '图的遍历方式', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'C', subject: '数据结构', chapter: '图' },
    };
    return questions[id];
  }),
  getTextbookQuestions: vi.fn(() => []),
  getExamQuestions: vi.fn(() => []),
  getExamQuestionsById: vi.fn(() => []),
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

vi.mock('@/store/useWeaknessStore', () => ({
  useWeaknessStore: {
    getState: () => ({
      detectWeakness: vi.fn().mockResolvedValue(undefined),
    }),
  },
}));


vi.mock('@/lib/db', () => ({
  db: {
    practiceRecords: {
      add: vi.fn().mockResolvedValue('rec-id'),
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
    questionReviews: {
      where: vi.fn(() => ({ equals: vi.fn(() => ({ toArray: vi.fn().mockResolvedValue([]) })) })),
      put: vi.fn().mockResolvedValue(undefined),
    },
    questionMastery: {
      where: vi.fn(() => ({ equals: vi.fn(() => ({ toArray: vi.fn().mockResolvedValue([]) })) })),
      put: vi.fn().mockResolvedValue(undefined),
    },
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

vi.mock('@/lib/api', () => ({
  api: {
    post: vi.fn().mockResolvedValue({}),
    get: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('@/utils/answerCheck', () => ({
  checkAnswer: vi.fn((userAnswer: string, question: any) => userAnswer === question.answer),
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
  getSM2Progress: vi.fn(() => null),
}));

vi.mock('@/store/useStudyProgressStore', () => ({
  useStudyProgressStore: {
    getState: () => ({
      recordPractice: vi.fn(),
    }),
  },
}));

import { usePracticeStore } from '../usePracticeStore';

describe('startKnowledgePointPractice', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
  });

  it('sets mode to weak-spot and loads questions', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    const state = usePracticeStore.getState();
    expect(state.mode).toBe('weak-spot');
    expect(state.subject).toBe('数据结构');
    expect(state.questions).toHaveLength(2);
    expect(state.currentQuestion?.id).toBe('q-1');
    expect(state.currentIndex).toBe(0);
    expect(state.isFinished).toBe(false);
  });

  it('does nothing with empty questionIds', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', []);

    expect(usePracticeStore.getState().mode).toBeNull();
  });

  it('skips unresolvable question IDs', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'nonexistent', 'q-2']);

    expect(usePracticeStore.getState().questions).toHaveLength(2);
  });

  it('sets currentQuestion to first question', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-3', 'q-1']);

    expect(usePracticeStore.getState().currentQuestion?.id).toBe('q-3');
  });

  it('sets chapter to null for cross-chapter practice', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1']);

    expect(usePracticeStore.getState().chapter).toBeNull();
  });
});

describe('submitAnswer', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
  });

  it('records correct answer result', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');

    const result = usePracticeStore.getState().results['q-1'];
    expect(result).toBeDefined();
    expect(result.isCorrect).toBe(true);
    expect(result.userAnswer).toBe('A');
  });

  it('records incorrect answer result', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'B');

    const result = usePracticeStore.getState().results['q-1'];
    expect(result.isCorrect).toBe(false);
  });

  it('does not overwrite existing result for same question', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().submitAnswer('q-1', 'B'); // should be ignored

    const result = usePracticeStore.getState().results['q-1'];
    expect(result.userAnswer).toBe('A');
  });
});

describe('lastSession snapshot', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    localStorage.clear();
  });

  it('creates snapshot on forceSubmit with mode and subject', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().forceSubmit();

    const snapshot = usePracticeStore.getState().lastSession;
    expect(snapshot).not.toBeNull();
    expect(snapshot?.mode).toBe('weak-spot');
    expect(snapshot?.subject).toBe('数据结构');
  });

  it('persists snapshot to localStorage', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().forceSubmit();

    const stored = JSON.parse(localStorage.getItem('daytrack-last-session') || '{}');
    expect(stored.mode).toBe('weak-spot');
    expect(stored.subject).toBe('数据结构');
  });
});
