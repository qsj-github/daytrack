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
  checkAnswer: vi.fn((userAnswer: string, q: { answer?: string }) => userAnswer === q.answer),
  isChoiceLike: vi.fn(() => true),
}));

vi.mock('@/services/adaptiveReviewService', () => ({
  computeAdaptiveReviewForQuestion: vi.fn().mockResolvedValue({
    sm2: { efFactor: 2.5, interval: 1, repetitions: 1, lastQuality: 3, nextReviewAt: Date.now() + 86400000 },
    recordFields: { qFactorBreakdown: 1, intervalBase: 1, intervalFinal: 1, urgencyMultiplier: 1, errorCompression: 0 },
  }),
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
import { db } from '@/lib/db';
import type { PracticeQuestion, PracticeRecord } from '@/types';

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
          question: questions[0]!,
          userAnswer: 'A',
          isCorrect: true,
          answeredAt: Date.now(),
        },
        q2: {
          question: questions[1]!,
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
        q1: { question: questions[0]!, userAnswer: 'a', isCorrect: false, answeredAt: 1 },
        q2: { question: questions[1]!, userAnswer: 'b', isCorrect: false, answeredAt: 2 },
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
        q1: { question: questions[0]!, userAnswer: 'A', isCorrect: true, answeredAt: 1 },
        q2: { question: questions[1]!, userAnswer: 'B', isCorrect: false, answeredAt: 2 },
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
        q1: { question: questions[0]!, userAnswer: 'A', isCorrect: true, answeredAt: 1 },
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

  it('最后一题 nextQuestion → 走 finishPractice 结算（回归：成绩丢失 + 定时器空转）', async () => {
    const questions = [makeQ('q1', 'choice'), makeQ('q2', 'choice')];
    usePracticeStore.setState({
      results: {
        q1: { question: questions[0]!, userAnswer: 'A', isCorrect: true, answeredAt: 1 },
        q2: { question: questions[1]!, userAnswer: 'A', isCorrect: true, answeredAt: 2 },
      },
      questions,
      mode: 'exam',
      subject: '408',
      currentIndex: 1,
      currentQuestion: questions[1]!,
      isFinished: false,
    });

    usePracticeStore.getState().nextQuestion();

    // 结算执行：成绩落库（修复前直接 isFinished 绕过 finishPractice，成绩永久丢失）
    expect(usePracticeStore.getState().isFinished).toBe(true);
    expect(studyProgressSpies.recordMockExamScore).toHaveBeenCalledWith('408', 2, 2);
    expect(wrongNoteSpies.endSession).toHaveBeenCalled();
  });

  it('finishPractice 幂等：重复结算不追加历史成绩', async () => {
    const questions = [makeQ('q1', 'choice')];
    usePracticeStore.setState({
      results: {
        q1: { question: questions[0]!, userAnswer: 'A', isCorrect: true, answeredAt: 1 },
      },
      questions,
      mode: 'exam',
      subject: '408',
      isFinished: false,
    });

    // 模拟"自动跳转定时器"与"手动下一题"先后触发结算的竞态
    usePracticeStore.getState().nextQuestion();
    usePracticeStore.getState().finishPractice();

    expect(studyProgressSpies.recordMockExamScore).toHaveBeenCalledTimes(1);
    expect(wrongNoteSpies.endSession).toHaveBeenCalledTimes(1);
  });
});

// ═══════════════════════════════════════════════
// forceSubmit 幂等守卫 — 并发调用只应写入一套 PracticeRecord
// ═══════════════════════════════════════════════
describe('forceSubmit 幂等守卫', () => {
  const makeQ = (id: string): PracticeQuestion =>
    ({ id, type: 'choice', answer: 'A', subject: '408', source: 'exam', difficulty: 'medium' } as unknown as PracticeQuestion);

  // 统计各次 bulkAdd 写入的 record 总数
  const totalBulkAdded = () =>
    (db.practiceRecords.bulkAdd as unknown as ReturnType<typeof vi.fn>).mock.calls.reduce(
      (sum: number, call: unknown[]) => sum + (call[0] as unknown[]).length,
      0,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // 避免 processWrongAnswer 真实异步诊断（无网络/副作用）
    wrongNoteSpies.processWrongAnswer.mockResolvedValue(true);
    // 至少两道题：并发下两路调用对同一批题各自重建重叠快照，才能复现重复写入
    usePracticeStore.setState({
      mode: 'exam',
      subject: '408',
      questions: [makeQ('q1'), makeQ('q2')],
      results: {},
      currentIndex: 0,
      isFinished: false,
    });
  });

  it('并发调用 forceSubmit 只写入一套 PracticeRecord（幂等守卫）', async () => {
    const p1 = usePracticeStore.getState().forceSubmit();
    const p2 = usePracticeStore.getState().forceSubmit();
    await Promise.all([p1, p2]);

    // 幂等守卫生效后仅一次 bulkAdd，且恰好写入这一批的全部题目记录
    expect((db.practiceRecords.bulkAdd as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
    expect(totalBulkAdded()).toBe(2);
  });
});

// ═══════════════════════════════════════════════
// forceSubmit × submitAnswer 并发——交卷循环期间用户的真实作答不能被
// "(未作答)" 占位覆盖，也不能重复落库（回归：交卷用起始快照判未答导致的覆盖 bug）
// ═══════════════════════════════════════════════
describe('forceSubmit 与 submitAnswer 并发竞态', () => {
  const makeQ = (id: string): PracticeQuestion =>
    ({ id, type: 'choice', answer: 'A', subject: '408', source: 'exam', difficulty: 'medium' } as unknown as PracticeQuestion);

  const bulkAddMock = () => db.practiceRecords.bulkAdd as unknown as ReturnType<typeof vi.fn>;
  const addMock = () => db.practiceRecords.add as unknown as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    wrongNoteSpies.processWrongAnswer.mockResolvedValue(true);
    usePracticeStore.setState({
      mode: 'exam',
      subject: '408',
      questions: [makeQ('q1'), makeQ('q2')],
      results: {},
      currentIndex: 0,
      isFinished: false,
      submittingAnswers: new Set<string>(),
      isSubmitting: false,
    });
  });

  it('交卷进行中提交的答案保留：无 "(未作答)" 记录、结果不被覆盖', async () => {
    // submitAnswer 先启动（挂在 SM-2 计算 await 上），交卷随后启动且快照里尚无 q1 作答
    const p1 = usePracticeStore.getState().submitAnswer('q1', 'A');
    const p2 = usePracticeStore.getState().forceSubmit();
    await Promise.all([p1, p2]);

    // 结果页数据：真实作答保留
    expect(usePracticeStore.getState().results['q1']?.userAnswer).toBe('A');
    expect(usePracticeStore.getState().isFinished).toBe(true);

    // 交卷批量落库不包含 q1 的 "(未作答)" 占位记录（只补 q2）
    const bulkRecords = bulkAddMock().mock.calls.flatMap((c: unknown[]) => c[0] as PracticeRecord[]);
    expect(bulkRecords.filter(r => r.questionId === 'q1')).toHaveLength(0);
    expect(bulkRecords.filter(r => r.questionId === 'q2')).toHaveLength(1);

    // q1 的真实记录经 add 单独落库（仅一条）
    const addedRecords = addMock().mock.calls.map((c: unknown[]) => c[0] as PracticeRecord);
    const q1Added = addedRecords.filter(r => r.questionId === 'q1');
    expect(q1Added).toHaveLength(1);
    expect(q1Added[0]?.userAnswer).toBe('A');
  });

  it('交卷落库期间的新提交被占位守卫驳回：不产生重复记录', async () => {
    // bulkAdd 挂起：模拟本地 IndexedDB 写入较慢的窗口期
    let resolveBulk!: () => void;
    bulkAddMock().mockImplementationOnce(() => new Promise<void>((res) => { resolveBulk = res; }));

    const submitting = usePracticeStore.getState().forceSubmit();
    await vi.waitFor(() => {
      expect(bulkAddMock()).toHaveBeenCalled();
    });

    // 占位结果已预写：落库期间用户点击选项应立即被 results 守卫驳回
    await usePracticeStore.getState().submitAnswer('q1', 'A');
    expect(addMock()).not.toHaveBeenCalled();
    expect(usePracticeStore.getState().results['q1']?.userAnswer).toBe('(未作答)');

    resolveBulk();
    await submitting;

    // 仅一批占位记录（q1+q2），无 q1 真实作答重复落库
    const bulkRecords = bulkAddMock().mock.calls.flatMap((c: unknown[]) => c[0] as PracticeRecord[]);
    expect(bulkRecords.filter(r => r.questionId === 'q1')).toHaveLength(1);
    expect(bulkRecords.filter(r => r.questionId === 'q2')).toHaveLength(1);
  });

  it('占位批量落库失败时回滚预写结果：题目仍可重试作答', async () => {
    bulkAddMock().mockRejectedValueOnce(new Error('bulkAdd boom'));
    await usePracticeStore.getState().forceSubmit();

    // 预写占位被回滚，不残留 "(未作答)" 假作答
    expect(usePracticeStore.getState().results).toEqual({});
    expect(usePracticeStore.getState().isFinished).toBe(false);

    // results 守卫未误伤：可正常重新提交
    await usePracticeStore.getState().submitAnswer('q1', 'A');
    expect(usePracticeStore.getState().results['q1']?.userAnswer).toBe('A');
  });
});
