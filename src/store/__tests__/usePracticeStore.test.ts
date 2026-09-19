import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PracticeRecord, PracticeQuestion } from '@/types';

// Mock the questions module before importing the store
vi.mock('@/data/questions', () => ({
  getQuestionById: vi.fn((id: string) => {
    const questions: Record<string, PracticeQuestion> = {
      'q-1': { id: 'q-1', question: '什么是二叉树?', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'A', subject: '数据结构', chapter: '树', source: 'textbook', difficulty: 'medium' },
      'q-2': { id: 'q-2', question: '解释堆排序', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'B', subject: '数据结构', chapter: '排序', source: 'textbook', difficulty: 'medium' },
      'q-3': { id: 'q-3', question: '图的遍历方式', type: 'choice', options: ['A', 'B', 'C', 'D'], answer: 'C', subject: '数据结构', chapter: '图', source: 'textbook', difficulty: 'medium' },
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
      bulkGet: vi.fn().mockResolvedValue([]),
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
      processWrongAnswer: vi.fn().mockResolvedValue(true),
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
  checkAnswer: vi.fn((userAnswer: string, question: PracticeQuestion) => userAnswer === question.answer),
  isChoiceLike: vi.fn((q: PracticeQuestion) => ['choice', 'multi-choice', 'judgment', 'fill-blank', 'match'].includes(q.type)),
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
      recordMockExamScore: vi.fn(),
      markChapterCompleted: vi.fn(),
    }),
  },
}));

import { usePracticeStore } from '../usePracticeStore';
import type { LastSessionSnapshot } from '@/types';
import { db } from '@/lib/db';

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

    const result = usePracticeStore.getState().results['q-1']!;
    expect(result).toBeDefined();
    expect(result.isCorrect).toBe(true);
    expect(result.userAnswer).toBe('A');
  });

  it('records incorrect answer result', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'B');

    const result = usePracticeStore.getState().results['q-1']!;
    expect(result.isCorrect).toBe(false);
  });

  it('does not overwrite existing result for same question', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().submitAnswer('q-1', 'B'); // should be ignored

    const result = usePracticeStore.getState().results['q-1']!;
    expect(result.userAnswer).toBe('A');
  });

  // 回归：submitAnswer 在 add 进 submittingAnswers 之后的提前返回（题目不存在/
  // 已有结果）原本无 finally 清理，id 会永久滞留集合中；forceSubmit 的交卷
  // 等待循环死等该集合清空 → 交卷永久挂起（isSubmitting 恒 true）。
  it('ghost questionId 提交不泄漏 submittingAnswers', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1']);

    await usePracticeStore.getState().submitAnswer('ghost-id', 'A');

    expect(usePracticeStore.getState().submittingAnswers.size).toBe(0);
  });

  it('ghost 提交后 forceSubmit 仍能完成（交卷等待不被挂起）', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1']);

    await usePracticeStore.getState().submitAnswer('ghost-id', 'A');
    await usePracticeStore.getState().forceSubmit();

    expect(usePracticeStore.getState().isFinished).toBe(true);
  });
});

describe('lastSession snapshot', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    localStorage.clear();
  });

  it('does NOT save snapshot on forceSubmit (fills in all unanswered)', async () => {
    // forceSubmit 会为未答题填充"(未作答)"，使所有题都有结果 → 练习已完成
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().forceSubmit();

    expect(usePracticeStore.getState().lastSession).toBeNull();
  });

  it('saves snapshot when finishPractice called with unanswered questions', async () => {
    // 用户点击"结束练习"提前退出，未答完所有题 → 应保存快照供断点续练
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    usePracticeStore.getState().finishPractice();

    const snapshot = usePracticeStore.getState().lastSession;
    expect(snapshot).not.toBeNull();
    expect(snapshot?.mode).toBe('weak-spot');
    expect(snapshot?.subject).toBe('数据结构');
  });

  it('persists snapshot to localStorage when practice interrupted early', async () => {
    // 2 题只答 1 题 → 用户点击"结束练习"提前退出，应保存快照供断点续练
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    usePracticeStore.getState().finishPractice();

    const stored = JSON.parse(localStorage.getItem('daytrack-last-session') || '{}');
    expect(stored.mode).toBe('weak-spot');
    expect(stored.subject).toBe('数据结构');
  });

  it('does NOT save snapshot when all questions answered (practice completed)', async () => {
    // 全部答完 → 练习已完成，不应保存快照（否则断点续练卡片显示错误进度）
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);

    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    await usePracticeStore.getState().submitAnswer('q-2', 'B');
    usePracticeStore.getState().finishPractice();

    expect(usePracticeStore.getState().lastSession).toBeNull();
    expect(localStorage.getItem('daytrack-last-session')).toBeNull();
  });
});

describe('exam mode snapshot', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    localStorage.clear();
  });

  it('does NOT save snapshot for exam mode on finishPractice', async () => {
    // 模拟 exam 模式：手动设置 mode 为 exam 并调用 finishPractice
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);
    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    // 手动切换为 exam 模式以测试 finishPractice 的分支
    usePracticeStore.setState({ mode: 'exam' });
    usePracticeStore.getState().finishPractice();

    expect(usePracticeStore.getState().lastSession).toBeNull();
    expect(localStorage.getItem('daytrack-last-session')).toBeNull();
  });

  it('clears existing snapshot when finishing exam mode', async () => {
    // 先保存一个非 exam 快照（未完成练习，用 finishPractice 直接调用）
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);
    await usePracticeStore.getState().submitAnswer('q-1', 'A');
    usePracticeStore.getState().finishPractice();
    expect(usePracticeStore.getState().lastSession).not.toBeNull();

    // 再以 exam 模式结束，应清除快照
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-2']);
    usePracticeStore.setState({ mode: 'exam' });
    usePracticeStore.getState().finishPractice();

    expect(usePracticeStore.getState().lastSession).toBeNull();
    expect(localStorage.getItem('daytrack-last-session')).toBeNull();
  });
});

describe('restoreLastSession guards', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    localStorage.clear();
  });

  it('skips exam mode snapshot and clears it', async () => {
    // 注入一个 exam 模式的旧快照（兼容升级前数据）
    const examSnapshot = {
      mode: 'exam',
      subject: 'ds',
      chapter: null,
      questions: [{ id: 'q-1' }],
      results: {},
      finishedAt: Date.now(),
      examElapsed: 100,
    };
    localStorage.setItem('daytrack-last-session', JSON.stringify(examSnapshot));
    usePracticeStore.setState({ lastSession: examSnapshot as unknown as LastSessionSnapshot });

    await usePracticeStore.getState().restoreLastSession();

    expect(usePracticeStore.getState().mode).toBeNull();
    expect(usePracticeStore.getState().lastSession).toBeNull();
    expect(localStorage.getItem('daytrack-last-session')).toBeNull();
  });

  it('skips empty questions snapshot and clears it', async () => {
    const emptySnapshot = {
      mode: 'chapter',
      subject: 'ds',
      chapter: 'tree',
      questions: [],
      results: {},
      finishedAt: Date.now(),
      examElapsed: 0,
    };
    localStorage.setItem('daytrack-last-session', JSON.stringify(emptySnapshot));
    usePracticeStore.setState({ lastSession: emptySnapshot as unknown as LastSessionSnapshot });

    await usePracticeStore.getState().restoreLastSession();

    expect(usePracticeStore.getState().mode).toBeNull();
    expect(usePracticeStore.getState().lastSession).toBeNull();
  });

  it('does nothing when lastSession is null', async () => {
    usePracticeStore.setState({ lastSession: null });
    await usePracticeStore.getState().restoreLastSession();
    expect(usePracticeStore.getState().mode).toBeNull();
  });
});

describe('snapshot lite results（快照瘦身）', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    localStorage.clear();
  });

  it('快照 results 不内嵌 question 副本（防 localStorage 配额溢出）', async () => {
    await usePracticeStore.getState().startKnowledgePointPractice('数据结构', ['q-1', 'q-2']);
    // 作答一道（startKnowledgePointPractice 后 store.results 为空）
    const q1 = usePracticeStore.getState().questions[0]!;
    await usePracticeStore.getState().submitAnswer(q1.id, 'A');
    usePracticeStore.getState().finishPractice();

    const raw = localStorage.getItem('daytrack-last-session');
    expect(raw).not.toBeNull();
    const snapshot = JSON.parse(raw!);
    const entries = Object.values(snapshot.results);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      const entry = e as { question?: unknown; questionId?: unknown; userAnswer?: unknown; isCorrect?: unknown };
      expect(entry.question).toBeUndefined();
      expect(typeof entry.questionId).toBe('string');
      expect(typeof entry.userAnswer).toBe('string');
      expect(typeof entry.isCorrect).toBe('boolean');
    }
  });

  it('恢复时从 questions 数组重建完整 results（含 question 引用）', async () => {
    const liteSnapshot = {
      mode: 'chapter',
      subject: 'ds',
      chapter: 'tree',
      questions: [
        { id: 'q-1', question: '题干1', type: 'choice', answer: 'A', source: 'textbook', subject: 'ds', difficulty: 'medium' },
        { id: 'q-2', question: '题干2', type: 'choice', answer: 'B', source: 'textbook', subject: 'ds', difficulty: 'medium' },
      ],
      results: {
        'q-1': { questionId: 'q-1', userAnswer: 'A', isCorrect: true, answeredAt: Date.now() - 1000 },
      },
      finishedAt: Date.now(),
      examElapsed: 60,
    };
    localStorage.setItem('daytrack-last-session', JSON.stringify(liteSnapshot));
    usePracticeStore.setState({ lastSession: liteSnapshot as unknown as LastSessionSnapshot });

    await usePracticeStore.getState().restoreLastSession();

    const state = usePracticeStore.getState();
    expect(state.mode).toBe('chapter');
    expect(state.results['q-1']).toBeDefined();
    expect(state.results['q-1']!.question).toBeDefined();
    expect(state.results['q-1']!.question.id).toBe('q-1');
    expect(state.results['q-1']!.userAnswer).toBe('A');
    // currentIndex 指向第一道未答题
    expect(state.currentQuestion?.id).toBe('q-2');
  });

  it('恢复时丢弃 questions 中缺失题目的条目，不崩溃', async () => {
    const orphanSnapshot = {
      mode: 'chapter',
      subject: 'ds',
      chapter: 'tree',
      questions: [
        { id: 'q-1', question: '题干1', type: 'choice', answer: 'A', source: 'textbook', subject: 'ds', difficulty: 'medium' },
      ],
      results: {
        'q-1': { questionId: 'q-1', userAnswer: 'A', isCorrect: true, answeredAt: Date.now() - 1000 },
        'q-x': { questionId: 'q-x', userAnswer: 'B', isCorrect: false, answeredAt: Date.now() - 500 },
      },
      finishedAt: Date.now(),
      examElapsed: 30,
    };
    localStorage.setItem('daytrack-last-session', JSON.stringify(orphanSnapshot));
    usePracticeStore.setState({ lastSession: orphanSnapshot as unknown as LastSessionSnapshot });

    await usePracticeStore.getState().restoreLastSession();

    const state = usePracticeStore.getState();
    expect(state.results['q-1']).toBeDefined();
    expect(state.results['q-x']).toBeUndefined();
  });
});

// ═══════════════════════════════════════════════
// startWrongQuestionPracticeByIds — 按 recordIds 启动错题练习
// ═══════════════════════════════════════════════

describe('startWrongQuestionPracticeByIds', () => {
  beforeEach(() => {
    usePracticeStore.getState().reset();
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([]);
  });

  it('空 recordIds 返回 false 且不启动练习', async () => {
    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds([]);
    expect(result).toBe(false);
    expect(usePracticeStore.getState().mode).toBeNull();
  });

  it('有效 records 启动错题练习并返回 true', async () => {
    // q-1, q-2 在 getQuestionById mock 中存在
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([
      { id: 'rec-1', questionId: 'q-1', subject: '数据结构', isCorrect: false, userId: 'test-user' },
      { id: 'rec-2', questionId: 'q-2', subject: '数据结构', isCorrect: false, userId: 'test-user' },
    ] as unknown as PracticeRecord[]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-1', 'rec-2'], '数据结构');

    expect(result).toBe(true);
    const state = usePracticeStore.getState();
    expect(state.mode).toBe('wrong-questions');
    expect(state.subject).toBe('数据结构');
    expect(state.questions).toHaveLength(2);
    // 按 questionId 排序：q-1 在 q-2 之前
    expect(state.questions[0]!.id).toBe('q-1');
    expect(state.currentQuestion?.id).toBe('q-1');
    expect(state.currentIndex).toBe(0);
  });

  it('records 全部无效（undefined）返回 false', async () => {
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([undefined, undefined]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-x', 'rec-y']);
    expect(result).toBe(false);
    expect(usePracticeStore.getState().mode).toBeNull();
  });

  it('同一题目的多条记录去重，questions 不重复', async () => {
    // 两条 record 指向同一题目 q-1
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([
      { id: 'rec-1', questionId: 'q-1', subject: '数据结构', isCorrect: false, userId: 'test-user' },
      { id: 'rec-2', questionId: 'q-1', subject: '数据结构', isCorrect: false, userId: 'test-user' },
    ] as unknown as PracticeRecord[]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-1', 'rec-2'], '数据结构');

    expect(result).toBe(true);
    expect(usePracticeStore.getState().questions).toHaveLength(1);
    expect(usePracticeStore.getState().questions[0]!.id).toBe('q-1');
  });

  it('subject 未传时用首条有效记录的 subject 兜底', async () => {
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([
      { id: 'rec-1', questionId: 'q-1', subject: '计算机网络', isCorrect: false, userId: 'test-user' },
    ] as unknown as PracticeRecord[]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-1']);

    expect(result).toBe(true);
    expect(usePracticeStore.getState().subject).toBe('计算机网络');
  });

  // 回归：recordIds 即便因上游污染（如离线队列跨账号条目生成的补弱计划）
  // 指向他人记录，也必须按当前账号过滤，不得加载他人错题
  it('他人账号的记录被过滤，全部无效时返回 false', async () => {
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([
      { id: 'rec-a', questionId: 'q-1', subject: '数据结构', isCorrect: false, userId: 'someone-else' },
    ] as unknown as PracticeRecord[]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-a'], '数据结构');

    expect(result).toBe(false);
    expect(usePracticeStore.getState().mode).toBeNull();
  });

  it('混合本人与他人记录时仅保留本人记录', async () => {
    vi.mocked(db.practiceRecords.bulkGet).mockResolvedValue([
      { id: 'rec-a', questionId: 'q-1', subject: '数据结构', isCorrect: false, userId: 'someone-else' },
      { id: 'rec-b', questionId: 'q-2', subject: '数据结构', isCorrect: false, userId: 'test-user' },
    ] as unknown as PracticeRecord[]);

    const result = await usePracticeStore.getState().startWrongQuestionPracticeByIds(['rec-a', 'rec-b'], '数据结构');

    expect(result).toBe(true);
    expect(usePracticeStore.getState().questions.map((q) => q.id)).toEqual(['q-2']);
  });
});
