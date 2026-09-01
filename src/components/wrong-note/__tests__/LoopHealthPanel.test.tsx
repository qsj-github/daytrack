/**
 * LoopHealthPanel 错题闭环健康度面板测试
 *
 * 覆盖: 漏斗五段数字(诊断/入计划/推进中/掌握的嵌套收敛)、
 * 未诊断选择型错题计数与标红、队列/同步信号渲染、failed 标红、
 * 健康状态零告警(信号卡不标红)。
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { PracticeRecord, User, WeaknessPlan } from '@/types';

const { mockGetQueueStats, mockGetSyncStats } = vi.hoisted(() => ({
  mockGetQueueStats: vi.fn(),
  mockGetSyncStats: vi.fn(),
}));

vi.mock('@/services/aiOfflineQueue', () => ({
  getQueueStats: mockGetQueueStats,
}));
vi.mock('@/services/sync/practiceSync', () => ({
  getSyncStats: mockGetSyncStats,
}));
vi.mock('@/data/questions', () => ({
  getQuestionById: (id: string) =>
    id === 'q-choice' || id === 'q-choice-undiag'
      ? { id, type: 'choice', question: '选择题', options: [] }
      : id === 'q-essay'
        ? { id, type: 'essay', question: '简答题' }
        : null,
}));

import LoopHealthPanel from '../LoopHealthPanel';

const FIXED_NOW = new Date('2026-08-31T12:00:00Z').getTime();

function makeRecord(i: number, overrides: Partial<PracticeRecord> = {}): PracticeRecord {
  return {
    id: `r${i}`,
    questionId: `q-choice`,
    userId: 'u1',
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: 'os',
    source: 'exam',
    answeredAt: FIXED_NOW - 86400000 * 2,
    reviewedCount: 0,
    ...overrides,
  } as PracticeRecord;
}

function makePlan(overrides: Partial<WeaknessPlan> = {}): WeaknessPlan {
  return {
    id: 'p1',
    userId: 'u1',
    subject: 'os',
    knowledgePoint: '进程调度',
    errorCategory: 'concept-misunderstood',
    phase: 'learning',
    mastery: 10,
    consecutiveCorrect: 0,
    consecutiveWrong: 0,
    recordIds: [],
    practiceCount: 0,
    correctCount: 0,
    detectedAt: FIXED_NOW - 86400000,
    lastPracticedAt: FIXED_NOW - 86400000,
    nextReviewAt: FIXED_NOW + 86400000,
    ...overrides,
  } as WeaknessPlan;
}

function seedStore(records: PracticeRecord[], plans: WeaknessPlan[]): void {
  useAuthStore.setState({ currentUser: { id: 'u1' } as unknown as User, isAuthenticated: true });
  useWrongNoteStore.setState({
    records,
    plans,
    isLoading: false,
    plansLoading: false,
    genes: [],
    deletedStack: [],
    selectedSubject: null,
    activeSession: null,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
  mockGetQueueStats.mockReturnValue({ pending: 0, processing: 0, failed: 0 });
  mockGetSyncStats.mockResolvedValue({ pending: 0, failed: 0 });
});

describe('LoopHealthPanel 漏斗', () => {
  it('五段嵌套收敛:总数 → 已诊断 → 已入计划 → 推进中 → 已掌握', () => {
    // r1: 诊断+入计划(learning 推进中);r2: 仅诊断;r3: 诊断+入计划(mastered);r4: 裸错题
    const records = [
      makeRecord(1, { errorGene: 'concept-misunderstood' }),
      makeRecord(2, { errorGene: 'calculation' }),
      makeRecord(3, { errorGene: 'confusion' }),
      makeRecord(4),
    ];
    const plans = [
      makePlan({ id: 'p1', recordIds: ['r1'] }),
      makePlan({ id: 'p2', recordIds: ['r3'], phase: 'mastered', mastery: 100 }),
    ];
    seedStore(records, plans);

    render(<LoopHealthPanel records={records} />);

    expect(screen.getByTestId('funnel-num-total').textContent).toBe('4');
    expect(screen.getByTestId('funnel-num-diagnosed').textContent).toBe('3');
    expect(screen.getByTestId('funnel-num-planned').textContent).toBe('2');
    expect(screen.getByTestId('funnel-num-progressing').textContent).toBe('1'); // 仅 r1 的 learning
    expect(screen.getByTestId('funnel-num-mastered').textContent).toBe('1');    // r3 phase=mastered
  });

  it('空 records:漏斗全 0,分段条仍渲染', () => {
    seedStore([], []);
    render(<LoopHealthPanel records={[]} />);
    expect(screen.getByTestId('funnel-num-total').textContent).toBe('0');
    expect(screen.getByTestId('funnel-num-diagnosed').textContent).toBe('0');
  });
});

describe('LoopHealthPanel 健康信号', () => {
  it('未诊断选择型错题计数并标红(简答题不计入)', () => {
    const records = [
      makeRecord(1, { questionId: 'q-choice-undiag' }),      // 选择题未诊断 → 计入
      makeRecord(2, { questionId: 'q-essay' }),               // 简答题未诊断 → 不计入
      makeRecord(3, { questionId: 'q-choice', errorGene: 'confusion' }), // 已诊断 → 不计入
    ];
    seedStore(records, []);

    render(<LoopHealthPanel records={records} />);

    expect(screen.getByTestId('signal-value-未诊断选择型错题').textContent).toBe('1');
    const card = screen.getByTestId('signal-未诊断选择型错题');
    expect(card.getAttribute('style')).toContain('var(--color-error)');
  });

  it('全部诊断完成时未诊断信号不标红', () => {
    const records = [makeRecord(1, { errorGene: 'confusion' })];
    seedStore(records, []);

    render(<LoopHealthPanel records={records} />);

    const card = screen.getByTestId('signal-未诊断选择型错题');
    expect(card.getAttribute('style')).not.toContain('var(--color-error)');
    expect(screen.getByTestId('signal-value-未诊断选择型错题').textContent).toBe('0');
  });

  it('队列 failed>0 标红;同步 stats mount 后异步渲染并随 failed 标红', async () => {
    vi.useRealTimers();
    mockGetQueueStats.mockReturnValue({ pending: 2, processing: 0, failed: 1 });
    mockGetSyncStats.mockResolvedValue({ pending: 3, failed: 2 });
    seedStore([], []);

    render(<LoopHealthPanel records={[]} />);

    expect(screen.getByTestId('signal-value-诊断重试队列').textContent).toBe('2 待重试 / 1 失败');
    expect(screen.getByTestId('signal-诊断重试队列').getAttribute('style')).toContain('var(--color-error)');

    await waitFor(() => {
      expect(screen.getByTestId('signal-value-同步待上报').textContent).toBe('3 待同步 / 2 失败');
    });
    expect(screen.getByTestId('signal-同步待上报').getAttribute('style')).toContain('var(--color-error)');
    expect(mockGetSyncStats).toHaveBeenCalledTimes(1);
  });

  it('SM-2 到期与逾期补弱计划数量渲染(正常态不标红)', async () => {
    // r1 nextReviewAt 已过 → due;plan1 nextReviewAt 已过且未 mastered → 逾期
    const records = [
      makeRecord(1, { nextReviewAt: FIXED_NOW - 1000 }),
      makeRecord(2, { nextReviewAt: FIXED_NOW + 86400000 }),
    ];
    const plans = [
      makePlan({ recordIds: ['r1'], nextReviewAt: FIXED_NOW - 1000 }),
      makePlan({ id: 'p2', recordIds: [], nextReviewAt: FIXED_NOW + 86400000 }),
    ];
    seedStore(records, plans);

    render(<LoopHealthPanel records={records} />);
    // fake timers 下冲刷 getSyncStats 的微任务,避免 setState 逃逸 act
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByTestId('signal-value-SM-2 今日到期').textContent).toBe('1');
    expect(screen.getByTestId('signal-value-逾期补弱计划').textContent).toBe('1');
    expect(screen.getByTestId('signal-SM-2 今日到期').getAttribute('style')).not.toContain('var(--color-error)');
  });

  it('全绿状态:五个信号均不标红', async () => {
    vi.useRealTimers();
    mockGetQueueStats.mockReturnValue({ pending: 0, processing: 0, failed: 0 });
    mockGetSyncStats.mockResolvedValue({ pending: 0, failed: 0 });
    const records = [makeRecord(1, { errorGene: 'confusion' })];
    seedStore(records, []);

    render(<LoopHealthPanel records={records} />);

    await waitFor(() => {
      expect(screen.getByTestId('signal-value-同步待上报').textContent).not.toBe('—');
    });
    for (const label of ['未诊断选择型错题', '诊断重试队列', '同步待上报', 'SM-2 今日到期', '逾期补弱计划']) {
      expect(screen.getByTestId(`signal-${label}`).getAttribute('style')).not.toContain('var(--color-error)');
    }
  });
});
