import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PracticeRecord, WeaknessPlan, MasteryLevel, ErrorGeneTag, User } from '../../types';
import type * as ErrorGeneServiceModule from '../../services/errorGeneService';
import { deriveMasteryLevel, useWrongNoteStore } from '../useWrongNoteStore';
import { db } from '../../lib/db';
import { useSettingsStore } from '../useSettingsStore';
import { useAuthStore } from '../useAuthStore';
import { getDeletedRecordIds } from '../../services/sync/practiceDelete';

const { mockApiDelete, mockFlushSync } = vi.hoisted(() => ({
  mockApiDelete: vi.fn(),
  mockFlushSync: vi.fn(),
}));

vi.mock('../../services/api', () => ({
  api: { delete: mockApiDelete, post: vi.fn(), get: vi.fn() },
}));
vi.mock('../../services/sync/practiceSync', () => ({
  flushPendingSync: mockFlushSync,
}));

vi.mock('../../services/errorGeneService', async (importOriginal) => {
  const actual = await importOriginal<typeof ErrorGeneServiceModule>();
  return {
    ...actual,
    analyzeErrorGenes: vi.fn(),
  };
});

vi.mock('../../services/adaptiveReviewService', () => ({
  computeAdaptiveReviewForQuestion: vi.fn(),
  getCurrentExamDday: vi.fn().mockReturnValue(-1),
}));

const { analyzeErrorGenes } = await import('../../services/errorGeneService');
const { computeAdaptiveReviewForQuestion } = await import('../../services/adaptiveReviewService');

// ── helpers ──

function makeRecord(overrides: Partial<PracticeRecord> = {}): PracticeRecord {
  return {
    id: 'rec-1',
    questionId: 'q-1',
    userId: 'main',
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: '数据结构',
    source: 'textbook',
    answeredAt: Date.now(),
    reviewedCount: 0,
    ...overrides,
  };
}

function makePlan(overrides: Partial<WeaknessPlan> = {}): WeaknessPlan {
  return {
    id: 'plan-1',
    userId: 'main',
    subject: '数据结构',
    knowledgePoint: '二叉树',
    errorCategory: 'concept-forgotten',
    phase: 'learning',
    mastery: 50,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds: ['rec-1'],
    practiceCount: 3,
    correctCount: 1,
    detectedAt: Date.now() - 86400000,
    lastPracticedAt: Date.now() - 3600000,
    nextReviewAt: Date.now() - 1000,
    ...overrides,
  };
}

function makeGene(overrides: Partial<ErrorGeneTag> = {}): ErrorGeneTag {
  return {
    id: 'gene-1',
    recordId: 'rec-1',
    category: 'concept-forgotten',
    knowledgePoint: '二叉树',
    reason: '概念遗忘',
    confidence: 0.8,
    suggestion: '复习二叉树定义',
    createdAt: Date.now(),
    ...overrides,
  };
}

// ═══════════════════════════════════════════════
// deriveMasteryLevel
// ═══════════════════════════════════════════════

describe('deriveMasteryLevel', () => {
  it('returns "new" when no plan and reviewedCount === 0', () => {
    const record = makeRecord({ reviewedCount: 0 });
    expect(deriveMasteryLevel(record)).toBe('new');
  });

  it('returns "failing" when no plan and reviewedCount > 0', () => {
    const record = makeRecord({ reviewedCount: 2 });
    expect(deriveMasteryLevel(record)).toBe('failing');
  });

  it('returns "mastered" when plan phase is mastered', () => {
    const record = makeRecord({ reviewedCount: 3 });
    const plan = makePlan({ phase: 'mastered', mastery: 100 });
    expect(deriveMasteryLevel(record, plan)).toBe('mastered');
  });

  it('returns "learning" when plan mastery >= 80', () => {
    const record = makeRecord({ reviewedCount: 2 });
    const plan = makePlan({ mastery: 85, phase: 'reviewing' });
    expect(deriveMasteryLevel(record, plan)).toBe('learning');
  });

  it('returns "learning" when plan mastery is exactly 80', () => {
    const record = makeRecord({ reviewedCount: 1 });
    const plan = makePlan({ mastery: 80, phase: 'practicing' });
    expect(deriveMasteryLevel(record, plan)).toBe('learning');
  });

  it('returns "struggling" when plan mastery >= 50 and < 80', () => {
    const record = makeRecord({ reviewedCount: 2 });
    const plan = makePlan({ mastery: 60, phase: 'learning' });
    expect(deriveMasteryLevel(record, plan)).toBe('struggling');
  });

  it('returns "struggling" when plan mastery is exactly 50', () => {
    const record = makeRecord({ reviewedCount: 1 });
    const plan = makePlan({ mastery: 50, phase: 'learning' });
    expect(deriveMasteryLevel(record, plan)).toBe('struggling');
  });

  it('returns "failing" when plan mastery < 50', () => {
    const record = makeRecord({ reviewedCount: 2 });
    const plan = makePlan({ mastery: 30, phase: 'detected' });
    expect(deriveMasteryLevel(record, plan)).toBe('failing');
  });

  it('returns "failing" when plan mastery is 0', () => {
    const record = makeRecord({ reviewedCount: 1 });
    const plan = makePlan({ mastery: 0, phase: 'detected' });
    expect(deriveMasteryLevel(record, plan)).toBe('failing');
  });

  it('always returns "mastered" regardless of mastery when phase is mastered', () => {
    const record = makeRecord({ reviewedCount: 5 });
    const plan = makePlan({ phase: 'mastered', mastery: 50 });
    expect(deriveMasteryLevel(record, plan)).toBe('mastered');
  });

  it('returns correct level across all mastery thresholds', () => {
    const record = makeRecord({ reviewedCount: 1 });
    const levels: [number, MasteryLevel][] = [
      [0, 'failing'],
      [25, 'failing'],
      [49, 'failing'],
      [50, 'struggling'],
      [65, 'struggling'],
      [79, 'struggling'],
      [80, 'learning'],
      [90, 'learning'],
      [99, 'learning'],
    ];
    for (const [mastery, expected] of levels) {
      const plan = makePlan({ mastery, phase: 'practicing' });
      expect(deriveMasteryLevel(record, plan)).toBe(expected);
    }
  });
});

// ═══════════════════════════════════════════════
// getTodayReviewQueue
// ═══════════════════════════════════════════════

describe('getTodayReviewQueue', () => {
  beforeEach(() => {
    useWrongNoteStore.setState({ records: [], plans: [] });
  });

  it('returns empty when no wrong records', () => {
    useWrongNoteStore.setState({ records: [], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toEqual([]);
  });

  it('includes records with no plan and reviewedCount === 0', () => {
    const record = makeRecord({ id: 'r1', reviewedCount: 0 });
    useWrongNoteStore.setState({ records: [record], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.id).toBe('r1');
  });

  it('excludes records with no plan and reviewedCount > 0', () => {
    const record = makeRecord({ id: 'r1', reviewedCount: 1 });
    useWrongNoteStore.setState({ records: [record], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(0);
  });

  it('includes records where plan.nextReviewAt <= now', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1' });
    const plan = makePlan({
      recordIds: ['r1'],
      phase: 'learning',
      mastery: 40,
      nextReviewAt: now - 1000,
    });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.id).toBe('r1');
  });

  it('excludes records where plan.nextReviewAt > now', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1' });
    const plan = makePlan({
      recordIds: ['r1'],
      phase: 'learning',
      mastery: 40,
      nextReviewAt: now + 86400000,
    });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(0);
  });

  it('excludes mastered records', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1' });
    const plan = makePlan({
      recordIds: ['r1'],
      phase: 'mastered',
      mastery: 100,
      nextReviewAt: now - 1000,
    });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(0);
  });

  it('sorts by overdue duration descending', () => {
    const now = Date.now();
    const r1 = makeRecord({ id: 'r1', answeredAt: now - 100000 });
    const r2 = makeRecord({ id: 'r2', answeredAt: now - 200000 });
    const r3 = makeRecord({ id: 'r3', answeredAt: now - 300000 });

    // r1: overdue by 10s, r2: overdue by 20s, r3: no plan, uses answeredAt
    const p1 = makePlan({ id: 'p1', recordIds: ['r1'], nextReviewAt: now - 10000, phase: 'learning', mastery: 40 });
    const p2 = makePlan({ id: 'p2', recordIds: ['r2'], nextReviewAt: now - 20000, phase: 'learning', mastery: 40 });

    useWrongNoteStore.setState({ records: [r1, r2, r3], plans: [p1, p2] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(3);
    // r2 most overdue (20s), then r1 (10s), then r3 (no plan, uses answeredAt which is 300s ago — most overdue)
    // Actually r3 has no plan so overdue = now - answeredAt = 300000, which is the largest
    expect(queue[0]!.id).toBe('r3');
    expect(queue[1]!.id).toBe('r2');
    expect(queue[2]!.id).toBe('r1');
  });

  it('enriches records with masteryLevel', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1', reviewedCount: 0 });
    const plan = makePlan({ recordIds: ['r1'], mastery: 85, phase: 'reviewing', nextReviewAt: now - 1000 });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.masteryLevel).toBe('learning');
  });

  it('enriches records with masteryLevel "new" when no plan', () => {
    const record = makeRecord({ id: 'r1', reviewedCount: 0 });
    useWrongNoteStore.setState({ records: [record], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue[0]!.masteryLevel).toBe('new');
  });

  it('marks records with reviewedCount >= 3 as isStubborn', () => {
    const record = makeRecord({ id: 'r1', reviewedCount: 3, isCorrect: false });
    useWrongNoteStore.setState({ records: [record], plans: [] });
    // Won't be in queue (no plan, reviewedCount > 0). Use a plan instead.
    const now = Date.now();
    const plan = makePlan({ recordIds: ['r1'], mastery: 30, phase: 'detected', nextReviewAt: now - 1000 });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.isStubborn).toBe(true);
  });

  it('does not mark records with reviewedCount < 3 as isStubborn', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1', reviewedCount: 2, isCorrect: false });
    const plan = makePlan({ recordIds: ['r1'], mastery: 30, phase: 'detected', nextReviewAt: now - 1000 });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.isStubborn).toBe(false);
  });

  it('enriches stubborn records with correct masteryLevel', () => {
    const now = Date.now();
    const record = makeRecord({ id: 'r1', reviewedCount: 4, isCorrect: false });
    const plan = makePlan({ recordIds: ['r1'], mastery: 25, phase: 'learning', nextReviewAt: now - 1000 });
    useWrongNoteStore.setState({ records: [record], plans: [plan] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue[0]!.isStubborn).toBe(true);
    expect(queue[0]!.masteryLevel).toBe('failing');
  });
});

// ═══════════════════════════════════════════════
// PracticeRecord backward compatibility
// ═══════════════════════════════════════════════

describe('PracticeRecord backward compatibility', () => {
  it('existing records without masteryLevel still work with deriveMasteryLevel', () => {
    // Simulate a legacy record that predates the masteryLevel field
    const legacyRecord: PracticeRecord = {
      id: 'legacy-1',
      questionId: 'q-old',
      userId: 'main',
      userAnswer: 'C',
      correctAnswer: 'A',
      isCorrect: false,
      subject: '数学',
      source: 'textbook',
      answeredAt: Date.now() - 86400000 * 30,
      reviewedCount: 2,
      // masteryLevel and isStubborn are absent (undefined)
    };

    // Should not throw
    expect(() => deriveMasteryLevel(legacyRecord)).not.toThrow();
    expect(deriveMasteryLevel(legacyRecord)).toBe('failing');
  });

  it('existing records without isStubborn default to false in getTodayReviewQueue', () => {
    const now = Date.now();
    const legacyRecord: PracticeRecord = {
      id: 'legacy-1',
      questionId: 'q-old',
      userId: 'main',
      userAnswer: 'C',
      correctAnswer: 'A',
      isCorrect: false,
      subject: '数学',
      source: 'textbook',
      answeredAt: now - 86400000,
      reviewedCount: 0,
      // isStubborn absent
    };
    useWrongNoteStore.setState({ records: [legacyRecord], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.isStubborn).toBe(false);
  });

  it('existing records without sm2 fields still work', () => {
    const record: PracticeRecord = {
      id: 'no-sm2',
      questionId: 'q-1',
      userId: 'main',
      userAnswer: 'B',
      correctAnswer: 'A',
      isCorrect: false,
      subject: '数据结构',
      source: 'textbook',
      answeredAt: Date.now(),
      reviewedCount: 0,
      // No sm2EfFactor, sm2Interval, sm2Repetitions, sm2LastQuality
    };

    expect(() => deriveMasteryLevel(record)).not.toThrow();
    expect(deriveMasteryLevel(record)).toBe('new');
  });

  it('existing records without nextReviewAt still work in getTodayReviewQueue', () => {
    const record: PracticeRecord = {
      id: 'no-next',
      questionId: 'q-1',
      userId: 'main',
      userAnswer: 'B',
      correctAnswer: 'A',
      isCorrect: false,
      subject: '数据结构',
      source: 'textbook',
      answeredAt: Date.now(),
      reviewedCount: 0,
      // nextReviewAt absent
    };
    useWrongNoteStore.setState({ records: [record], plans: [] });
    const queue = useWrongNoteStore.getState().getTodayReviewQueue();
    expect(queue).toHaveLength(1);
  });
});

// ═══════════════════════════════════════════════
// getGenesByQuestionId — 错因复发预警用的两步查询
// ═══════════════════════════════════════════════

describe('getGenesByQuestionId', () => {
  beforeEach(async () => {
    // 清空 fake-indexeddb 中相关表，保证测试隔离
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
  });

  it('无错题记录时返回空数组', async () => {
    const genes = await useWrongNoteStore.getState().getGenesByQuestionId('q-none');
    expect(genes).toEqual([]);
  });

  it('返回该题目历史错因基因，按 createdAt 倒序（最近错因在前）', async () => {
    const now = Date.now();
    // 两条错题记录指向同一题目 q-1
    await db.practiceRecords.bulkAdd([
      makeRecord({ id: 'rec-old', questionId: 'q-1', isCorrect: false, userId: 'main' }),
      makeRecord({ id: 'rec-new', questionId: 'q-1', isCorrect: false, userId: 'main' }),
    ]);
    // 两条错因基因，旧的 createdAt 较小
    await db.errorGenes.bulkAdd([
      makeGene({ id: 'gene-old', recordId: 'rec-old', createdAt: now - 86400000, knowledgePoint: '二叉树' }),
      makeGene({ id: 'gene-new', recordId: 'rec-new', createdAt: now, knowledgePoint: '二叉树' }),
    ]);

    const genes = await useWrongNoteStore.getState().getGenesByQuestionId('q-1');
    expect(genes).toHaveLength(2);
    expect(genes[0]!.id).toBe('gene-new');
    expect(genes[1]!.id).toBe('gene-old');
  });

  it('过滤掉正确记录（isCorrect=true 的不参与查询）', async () => {
    await db.practiceRecords.bulkAdd([
      makeRecord({ id: 'rec-right', questionId: 'q-1', isCorrect: true, userId: 'main' }),
    ]);
    await db.errorGenes.add(makeGene({ id: 'gene-1', recordId: 'rec-right' }));

    const genes = await useWrongNoteStore.getState().getGenesByQuestionId('q-1');
    expect(genes).toEqual([]);
  });

  it('过滤掉其他用户的错题记录', async () => {
    await db.practiceRecords.bulkAdd([
      makeRecord({ id: 'rec-other', questionId: 'q-1', isCorrect: false, userId: 'other-user' }),
    ]);
    await db.errorGenes.add(makeGene({ id: 'gene-other', recordId: 'rec-other' }));

    const genes = await useWrongNoteStore.getState().getGenesByQuestionId('q-1');
    expect(genes).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
// deleteRecord — 计划状态与 DB 事务一致性
// ═══════════════════════════════════════════════

describe('deleteRecord', () => {
  beforeEach(async () => {
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    await db.weakPlans.clear();
    useWrongNoteStore.setState({
      records: [],
      genes: [],
      plans: [],
      deletedStack: [],
    });
  });

  it('删除共享计划中的一条记录时，计划应保留剩余记录', async () => {
    // 计划 P1 关联两条错题记录 R1、R2
    const r1 = makeRecord({ id: 'r1', questionId: 'q-1' });
    const r2 = makeRecord({ id: 'r2', questionId: 'q-2' });
    const plan = makePlan({ id: 'p1', recordIds: ['r1', 'r2'] });

    await db.practiceRecords.bulkAdd([r1, r2]);
    await db.weakPlans.add(plan);

    useWrongNoteStore.setState({
      records: [r1, r2],
      plans: [plan],
    });

    await useWrongNoteStore.getState().deleteRecord('r1');

    const state = useWrongNoteStore.getState();
    // R1 已从 records 移除
    expect(state.records.map(r => r.id)).toEqual(['r2']);
    // 计划 P1 仍在 state 中，且 recordIds 只剩 R2
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]!.id).toBe('p1');
    expect(state.plans[0]!.recordIds).toEqual(['r2']);
    // DB 中计划也保留了 R2
    // Dexie get 对不存在的 key 返回 undefined（非 null），not.toBeNull() 恒通过无法检测
    const dbPlan = await db.weakPlans.get('p1');
    expect(dbPlan).toBeDefined();
    expect(dbPlan!.recordIds).toEqual(['r2']);
  });

  it('删除计划中最后一条记录时，计划应被移除', async () => {
    const r1 = makeRecord({ id: 'r1', questionId: 'q-1' });
    const plan = makePlan({ id: 'p1', recordIds: ['r1'] });

    await db.practiceRecords.add(r1);
    await db.weakPlans.add(plan);

    useWrongNoteStore.setState({
      records: [r1],
      plans: [plan],
    });

    await useWrongNoteStore.getState().deleteRecord('r1');

    const state = useWrongNoteStore.getState();
    expect(state.records).toEqual([]);
    expect(state.plans).toEqual([]);
    // DB 中计划已删除
    const dbPlan = await db.weakPlans.get('p1');
    expect(dbPlan).toBeUndefined();
  });

  it('undoDelete 应恢复已删除的记录及其关联的计划记录', async () => {
    const r1 = makeRecord({ id: 'r1', questionId: 'q-1' });
    const r2 = makeRecord({ id: 'r2', questionId: 'q-2' });
    const plan = makePlan({ id: 'p1', recordIds: ['r1', 'r2'] });

    await db.practiceRecords.bulkAdd([r1, r2]);
    await db.weakPlans.add(plan);

    useWrongNoteStore.setState({
      records: [r1, r2],
      plans: [plan],
    });

    await useWrongNoteStore.getState().deleteRecord('r1');
    // 撤销
    const ok = await useWrongNoteStore.getState().undoDelete();
    expect(ok).toBe(true);

    const state = useWrongNoteStore.getState();
    // R1 恢复到 records
    expect(state.records.map(r => r.id).sort()).toEqual(['r1', 'r2']);
    // 计划 P1 的 recordIds 恢复为 [r1, r2]
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]!.id).toBe('p1');
    expect(state.plans[0]!.recordIds.sort()).toEqual(['r1', 'r2']);
  });

  it('删除整删计划时清理任务反向引用，undo 后还原', async () => {
    await db.tasks.clear();
    const r1 = makeRecord({ id: 'r1', questionId: 'q-1' });
    const plan = makePlan({ id: 'p1', recordIds: ['r1'] });
    const task = {
      id: 'task-1',
      title: '补弱任务',
      status: 'todo' as const,
      priority: 'medium' as const,
      dueDate: null,
      totalFocusTime: 0,
      tags: [],
      linkedWeaknessPlanIds: ['p1', 'p-other'],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await db.practiceRecords.add(r1);
    await db.weakPlans.add(plan);
    await db.tasks.add(task);

    useWrongNoteStore.setState({ records: [r1], plans: [plan], deletedStack: [] });

    await useWrongNoteStore.getState().deleteRecord('r1');

    // 计划被整删，任务引用移除但保留其他计划引用
    const afterDelete = await db.tasks.get('task-1');
    expect(afterDelete!.linkedWeaknessPlanIds).toEqual(['p-other']);

    // undo 还原任务引用（快照即删除前真值）
    await useWrongNoteStore.getState().undoDelete();
    const afterUndo = await db.tasks.get('task-1');
    expect(afterUndo!.linkedWeaknessPlanIds).toEqual(['p1', 'p-other']);
    expect(await db.weakPlans.get('p1')).toBeDefined();
  });

  it('删除仅部分匹配的计划时不影响任务引用（计划未被整删）', async () => {
    await db.tasks.clear();
    const r1 = makeRecord({ id: 'r1', questionId: 'q-1' });
    const r2 = makeRecord({ id: 'r2', questionId: 'q-2' });
    const plan = makePlan({ id: 'p1', recordIds: ['r1', 'r2'] });
    const task = {
      id: 'task-1',
      title: '补弱任务',
      status: 'todo' as const,
      priority: 'medium' as const,
      dueDate: null,
      totalFocusTime: 0,
      tags: [],
      linkedWeaknessPlanIds: ['p1'],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await db.practiceRecords.bulkAdd([r1, r2]);
    await db.weakPlans.add(plan);
    await db.tasks.add(task);

    useWrongNoteStore.setState({ records: [r1], plans: [plan], deletedStack: [] });

    await useWrongNoteStore.getState().deleteRecord('r1');

    // 计划仍在（剩 r2），任务引用不动
    const afterDelete = await db.tasks.get('task-1');
    expect(afterDelete!.linkedWeaknessPlanIds).toEqual(['p1']);
    expect(await db.weakPlans.get('p1')).toBeDefined();
  });
});

// ═══════════════════════════════════════════════
// processCorrectAnswerForRecords — 查库反查计划推进
// ═══════════════════════════════════════════════

describe('processCorrectAnswerForRecords', () => {
  beforeEach(async () => {
    await db.practiceRecords.clear();
    await db.weakPlans.clear();
    await db.tasks.clear();
    useWrongNoteStore.setState({ records: [], plans: [], deletedStack: [] });
  });

  it('内存 plans 为空时仍按记录 id 查库推进计划进度', async () => {
    // planId 必须符合 createWeaknessPlan/processCorrectAnswer 的确定性规则
    const planId = 'main:数据结构-二叉树-concept-forgotten';
    const plan = makePlan({ id: planId, recordIds: ['rec-1'], practiceCount: 3, correctCount: 1 });
    await db.weakPlans.add(plan);
    // 关键：不加载内存 plans（fetchPlans 仅突破页调用的真实场景）
    useWrongNoteStore.setState({ plans: [] });

    const advanced = await useWrongNoteStore.getState().processCorrectAnswerForRecords(['rec-1']);

    expect(advanced).toBe(1);
    const updated = await db.weakPlans.get(planId);
    expect(updated!.practiceCount).toBe(4);
    expect(updated!.correctCount).toBe(2);
    expect(updated!.consecutiveCorrect).toBe(1);
    expect(updated!.syncStatus).toBe('pending');
    expect(updated!.updatedAt).toBeDefined();
  });

  it('无关联计划时返回 0 且不创建计划', async () => {
    const advanced = await useWrongNoteStore.getState().processCorrectAnswerForRecords(['rec-none']);
    expect(advanced).toBe(0);
    expect(await db.weakPlans.count()).toBe(0);
  });

  it('空入参直接返回 0', async () => {
    expect(await useWrongNoteStore.getState().processCorrectAnswerForRecords([])).toBe(0);
  });
});

// ═══════════════════════════════════════════════
// processWrongAnswer — 错题基因回写
// ═══════════════════════════════════════════════

describe('processWrongAnswer — 错题基因回写', () => {
  beforeEach(async () => {
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    await db.weakPlans.clear();
    useWrongNoteStore.setState({
      records: [],
      genes: [],
      plans: [],
      deletedStack: [],
    });
    useSettingsStore.setState({
      settings: { id: 'main' },
      isLoading: false,
    });
    vi.clearAllMocks();
  });

  it('成功后回写 errorGene，且不修改 SM-2 / 复习进度字段', async () => {
    const now = Date.now();
    const record = makeRecord({
      id: 'rec-wrong',
      questionId: 'q-1',
      isCorrect: false,
      subject: '数据结构',
      sm2EfFactor: 2.5,
      sm2Interval: 3,
      sm2Repetitions: 1,
      sm2LastQuality: 3,
      nextReviewAt: now + 7 * 24 * 60 * 60 * 1000,
      errorGene: undefined,
      answeredAt: now,
    });
    await db.practiceRecords.add(record);

    vi.mocked(analyzeErrorGenes).mockResolvedValue({
      genes: [{
        category: 'concept-misunderstood',
        knowledgePoint: '二叉树',
        reason: '概念混淆',
        confidence: 0.85,
        suggestion: '复习二叉树定义',
      }],
      weakPlan: {
        learningMaterial: '复习材料',
        practiceStrategy: '多练习',
      },
    });

    const result = await useWrongNoteStore.getState().processWrongAnswer(record);
    expect(result).toBe(true);

    const updatedRecord = await db.practiceRecords.get('rec-wrong');
    expect(updatedRecord).toBeDefined();
    expect(updatedRecord!.errorGene).toBe('concept-misunderstood');
    expect(updatedRecord!.errorGeneConfidence).toBe(0.85);
    // SM-2 / 复习进度字段不应被诊断覆盖，保持此前状态
    expect(updatedRecord!.sm2EfFactor).toBe(2.5);
    expect(updatedRecord!.sm2Interval).toBe(3);
    expect(updatedRecord!.sm2Repetitions).toBe(1);
    expect(updatedRecord!.sm2LastQuality).toBe(3);
    expect(updatedRecord!.nextReviewAt).toBe(now + 7 * 24 * 60 * 60 * 1000);
    expect(updatedRecord!.qFactorBreakdown).toBeUndefined();
    expect(updatedRecord!.intervalBase).toBeUndefined();
    expect(updatedRecord!.intervalFinal).toBeUndefined();
    expect(updatedRecord!.urgencyMultiplier).toBeUndefined();
    expect(updatedRecord!.errorCompression).toBeUndefined();

    const genes = await db.errorGenes.where('recordId').equals('rec-wrong').toArray();
    expect(genes).toHaveLength(1);
    expect(genes[0]!.category).toBe('concept-misunderstood');

    const plans = await db.weakPlans.toArray();
    expect(plans.length).toBeGreaterThanOrEqual(1);
  });

  it('analyzeErrorGenes 返回 null 时不修改 record', async () => {
    const now = Date.now();
    const record = makeRecord({
      id: 'rec-no-gene',
      questionId: 'q-2',
      isCorrect: false,
      subject: '数据结构',
      sm2EfFactor: undefined,
      errorGene: undefined,
      answeredAt: now,
    });
    await db.practiceRecords.add(record);

    vi.mocked(analyzeErrorGenes).mockResolvedValue(null);

    const updateSpy = vi.spyOn(db.practiceRecords, 'update');

    const result = await useWrongNoteStore.getState().processWrongAnswer(record);
    expect(result).toBe(false);

    const calls = updateSpy.mock.calls.filter(
      ([id]) => id === 'rec-no-gene'
    );
    expect(calls.length).toBe(0);

    const updatedRecord = await db.practiceRecords.get('rec-no-gene');
    expect(updatedRecord!.errorGene).toBeUndefined();
    expect(updatedRecord!.sm2EfFactor).toBeUndefined();

    const genes = await db.errorGenes.where('recordId').equals('rec-no-gene').toArray();
    expect(genes).toHaveLength(0);

    updateSpy.mockRestore();
  });

  it('computeAdaptiveReviewForQuestion 抛出异常时不阻断流程，weakPlans 和 errorGenes 仍被写入', async () => {
    const now = Date.now();
    const record = makeRecord({
      id: 'rec-catch-error',
      questionId: 'q-3',
      isCorrect: false,
      subject: '数据结构',
      sm2EfFactor: undefined,
      errorGene: undefined,
      answeredAt: now,
    });
    await db.practiceRecords.add(record);

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.mocked(analyzeErrorGenes).mockResolvedValue({
      genes: [{
        category: 'concept-misunderstood',
        knowledgePoint: '二叉树',
        reason: '概念混淆',
        confidence: 0.9,
        suggestion: '复习二叉树',
      }],
      weakPlan: {
        learningMaterial: '材料',
        practiceStrategy: '策略',
      },
    });

    vi.mocked(computeAdaptiveReviewForQuestion).mockRejectedValue(new Error('SM-2 calculation failed'));

    const result = await useWrongNoteStore.getState().processWrongAnswer(record);
    expect(result).toBe(true);

    const genes = await db.errorGenes.where('recordId').equals('rec-catch-error').toArray();
    expect(genes).toHaveLength(1);
    expect(genes[0]!.category).toBe('concept-misunderstood');

    const plans = await db.weakPlans.toArray();
    expect(plans.length).toBeGreaterThanOrEqual(1);

    consoleErrorSpy.mockRestore();
  });
});

// ═══════════════════════════════════════════════
// processWrongAnswer — 不覆盖复习进度 (竞态修复)
// ═══════════════════════════════════════════════

describe('processWrongAnswer 不覆盖复习进度 (竞态修复)', () => {
  beforeEach(async () => {
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    await db.weakPlans.clear();
    useWrongNoteStore.setState({
      records: [],
      genes: [],
      plans: [],
      deletedStack: [],
    });
    useSettingsStore.setState({
      settings: { id: 'main' },
      isLoading: false,
    });
    vi.clearAllMocks();
  });

  it('AI 诊断回填不覆盖用户已更新的复习进度字段', async () => {
    const now = Date.now();
    const baseRecord = makeRecord({
      id: 'r-race',
      questionId: 'qq',
      userId: 'u1',
      isCorrect: false,
      subject: '数据结构',
      sm2Repetitions: 1,
      nextReviewAt: now,
      reviewedCount: 0,
    });
    await db.practiceRecords.put(baseRecord);
    // 模拟 markAsReviewed 已把复习进度更新为 repetitions=3, nextReviewAt=很大值
    await db.practiceRecords.update('r-race', { sm2Repetitions: 3, nextReviewAt: 9999999999999, reviewedCount: 2 });

    vi.mocked(analyzeErrorGenes).mockResolvedValue({
      genes: [{
        category: 'concept-misunderstood',
        knowledgePoint: '二叉树',
        reason: '概念混淆',
        confidence: 0.85,
        suggestion: '复习二叉树定义',
      }],
      weakPlan: {
        learningMaterial: '材料',
        practiceStrategy: '策略',
      },
    });

    // 模拟诊断落地时重算出的 SM-2 值（基于"答错那刻"快照）
    const adaptiveNow = now;
    vi.mocked(computeAdaptiveReviewForQuestion).mockResolvedValue({
      sm2: {
        questionId: 'qq',
        efFactor: 2.0,
        interval: 1,
        repetitions: 0,
        nextReviewAt: adaptiveNow + 1000,
        lastReviewAt: adaptiveNow,
        lastQuality: 2 as const,
      },
      qFinal: 2,
      qBreakdown: { base: 2, speedBonus: 0, stabilityBonus: 0, confidenceBonus: 0, errorPenalty: 0, dDayBonus: 0, qBeforeClamp: 2 },
      intervalResult: { baseInterval: 1, finalIntervalDays: 1, urgencyMultiplier: 1, errorCompression: 1 },
      recordFields: {
        sm2EfFactor: 2.0,
        sm2Interval: 1,
        sm2Repetitions: 0,
        sm2LastQuality: 2 as const,
        nextReviewAt: adaptiveNow + 1000,
        qFactorBreakdown: { base: 2, speed: 0, stability: 0, confidence: 0, errorPenalty: 0, dDayBonus: 0, qFinal: 2 },
        intervalBase: 1,
        intervalFinal: 1,
        urgencyMultiplier: 1,
        errorCompression: 1,
      },
    });

    const result = await useWrongNoteStore.getState().processWrongAnswer(baseRecord);
    expect(result).toBe(true);

    const rec = await db.practiceRecords.get('r-race');
    expect(rec!.sm2Repetitions).toBe(3);
    expect(rec!.nextReviewAt).toBe(9999999999999);
    expect(rec!.reviewedCount).toBe(2);
    expect(rec!.errorGene).toBeDefined();
    expect(rec!.errorGene).toBe('concept-misunderstood');
  });
});

// ═══════════════════════════════════════════════
// deleteRecord / undoDelete — 删除传播（墓碑）
// ═══════════════════════════════════════════════

describe('删除传播（墓碑 + 撤销重推）', () => {
  beforeEach(async () => {
    localStorage.clear();
    mockApiDelete.mockReset();
    mockFlushSync.mockReset();
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    await db.weakPlans.clear();
    useWrongNoteStore.setState({ records: [], genes: [], plans: [], deletedStack: [] });
    useAuthStore.setState({
      isAuthenticated: true,
      currentUser: { id: 'u1' } as unknown as User,
    });
  });

  it('登录用户删除写入墓碑并尝试清除服务端副本；撤销后置回 pending 重推', async () => {
    mockApiDelete.mockResolvedValue({ ok: true, deleted: 1 });
    const r = makeRecord({ id: 'r-del', userId: 'u1', syncStatus: 'synced' });
    await db.practiceRecords.add(r);
    useWrongNoteStore.setState({ records: [r] });

    await useWrongNoteStore.getState().deleteRecord('r-del');
    // purge 成功清除服务端副本后墓碑随之清空（重试队列消费完毕）
    await vi.waitFor(() => expect(mockApiDelete).toHaveBeenCalledWith('/api/sync/practice/r-del'));
    expect(getDeletedRecordIds('u1')).toEqual([]);

    // 撤销：置回 pending（purge 可能已抢先删除服务端副本，重推可按原 client_id 重建）
    expect(await useWrongNoteStore.getState().undoDelete()).toBe(true);
    const restored = await db.practiceRecords.get('r-del');
    expect(restored?.syncStatus).toBe('pending');
    expect(mockFlushSync).toHaveBeenCalled();
  });

  it('离线删除：purge 失败墓碑保留；撤销后墓碑清除', async () => {
    mockApiDelete.mockRejectedValue(new Error('offline'));
    const r = makeRecord({ id: 'r-off', userId: 'u1', syncStatus: 'synced' });
    await db.practiceRecords.add(r);
    useWrongNoteStore.setState({ records: [r] });

    await useWrongNoteStore.getState().deleteRecord('r-off');
    await vi.waitFor(() => expect(mockApiDelete).toHaveBeenCalled());
    expect(getDeletedRecordIds('u1')).toEqual(['r-off']); // 保留供下轮重试

    await useWrongNoteStore.getState().undoDelete();
    expect(getDeletedRecordIds('u1')).toEqual([]);
  });

  it('未登录（main）记录删除不写墓碑、不发请求', async () => {
    useAuthStore.setState({ isAuthenticated: false, currentUser: null });
    const r = makeRecord({ id: 'r-main', userId: 'main' });
    await db.practiceRecords.add(r);
    useWrongNoteStore.setState({ records: [r] });

    await useWrongNoteStore.getState().deleteRecord('r-main');
    expect(getDeletedRecordIds('main')).toEqual([]);
    expect(mockApiDelete).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
// processWrongAnswer — 诊断晚于上报时重推（错因标签随行）
// ═══════════════════════════════════════════════

describe('processWrongAnswer — 诊断晚于上报时重推', () => {
  beforeEach(async () => {
    mockFlushSync.mockReset();
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    await db.weakPlans.clear();
    useWrongNoteStore.setState({ records: [], genes: [], plans: [], deletedStack: [] });
    useSettingsStore.setState({ settings: { id: 'main' }, isLoading: false });
    useAuthStore.setState({
      isAuthenticated: true,
      currentUser: { id: 'u1' } as unknown as User,
    });
    vi.mocked(analyzeErrorGenes).mockResolvedValue({
      genes: [{
        category: 'concept-forgotten',
        knowledgePoint: '二叉树',
        reason: '概念遗忘',
        confidence: 0.8,
        suggestion: '复习二叉树',
      }],
      weakPlan: { learningMaterial: '材料', practiceStrategy: '策略' },
    });
  });

  it('记录已 synced → 诊断完成后置回 pending 并触发冲刷（服务端补写 genes）', async () => {
    const record = makeRecord({ id: 'rec-sync', userId: 'u1', syncStatus: 'synced' });
    await db.practiceRecords.add(record);

    const ok = await useWrongNoteStore.getState().processWrongAnswer(record);
    expect(ok).toBe(true);
    expect((await db.practiceRecords.get('rec-sync'))?.syncStatus).toBe('pending');
    expect(mockFlushSync).toHaveBeenCalled();
  });

  it('记录仍为 pending → 不重复置位、不额外触发冲刷', async () => {
    const record = makeRecord({ id: 'rec-pend', userId: 'u1', syncStatus: 'pending' });
    await db.practiceRecords.add(record);

    const ok = await useWrongNoteStore.getState().processWrongAnswer(record);
    expect(ok).toBe(true);
    expect((await db.practiceRecords.get('rec-pend'))?.syncStatus).toBe('pending');
    expect(mockFlushSync).not.toHaveBeenCalled();
  });
});
