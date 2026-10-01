import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import type { PracticeRecord, User } from '@/types';
import { __resetSyncStateForTests, flushPendingSync } from '../practiceSync';
import { getDeletedRecordIds, recordDeletedRecord } from '../practiceDelete';

const { mockPost, mockDelete } = vi.hoisted(() => ({ mockPost: vi.fn(), mockDelete: vi.fn() }));
vi.mock('@/services/api', () => ({ api: { post: mockPost, delete: mockDelete } }));

function makeRecord(i: number): PracticeRecord {
  return {
    id: `r${i}`,
    questionId: `q${i}`,
    userId: 'u1',
    userAnswer: 'A',
    correctAnswer: 'B',
    isCorrect: false,
    subject: 'os',
    source: 'exam',
    answeredAt: 1000 + i,
    reviewedCount: 0,
    syncStatus: 'pending',
  } as unknown as PracticeRecord;
}

async function seed(n: number): Promise<void> {
  await db.practiceRecords.bulkPut(Array.from({ length: n }, (_, i) => makeRecord(i + 1)));
}

async function statusMap(): Promise<Record<string, string | undefined>> {
  const all = await db.practiceRecords.toArray();
  return Object.fromEntries(all.map(r => [r.id, r.syncStatus]));
}

function rejectWithStatus(status: number): Error {
  return Object.assign(new Error(`请求失败: ${status}`), { status });
}

/** 按批内是否含毒丸/瞬态 client_id 决定 mock 行为 */
function mockPoison(poisonIds: string[], transientIds: string[] = []): void {
  mockPost.mockImplementation(async (_path: string, body: { records: { client_id: string }[] }) => {
    const ids = body.records.map(r => r.client_id);
    if (ids.some(id => transientIds.includes(id))) throw rejectWithStatus(429);
    if (ids.some(id => poisonIds.includes(id))) throw rejectWithStatus(422);
    return {};
  });
}

describe('flushPendingSync outbox 冲刷', () => {
  beforeEach(async () => {
    mockPost.mockReset();
    mockDelete.mockReset();
    __resetSyncStateForTests();
    localStorage.clear();
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    useAuthStore.setState({
      isAuthenticated: true,
      currentUser: { id: 'u1' } as unknown as User,
    });
  });

  it('整批 200 → 全部 synced,单次批量请求', async () => {
    await seed(3);
    mockPost.mockResolvedValue({});
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 3, failed: 0 });
    expect(mockPost).toHaveBeenCalledTimes(1);
    const payload = mockPost.mock.calls.at(0)?.[1] as { records: { client_id: string }[] };
    expect(payload.records.map(r => r.client_id)).toEqual(['r1', 'r2', 'r3']);
    const statuses = await statusMap();
    expect(statuses).toEqual({ r1: 'synced', r2: 'synced', r3: 'synced' });
  });

  it('429 限流 → 瞬态:全部保持 pending,绝不标 failed', async () => {
    await seed(3);
    mockPost.mockRejectedValue(rejectWithStatus(429));
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 0, failed: 0 });
    const statuses = await statusMap();
    expect(Object.values(statuses).every(s => s === 'pending')).toBe(true);
  });

  it('401 → 瞬态中止:全部保持 pending', async () => {
    await seed(2);
    mockPost.mockRejectedValue(rejectWithStatus(401));
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 0, failed: 0 });
    expect(Object.values(await statusMap()).every(s => s === 'pending')).toBe(true);
  });

  it('网络错误(无 status)→ 瞬态:全部保持 pending', async () => {
    await seed(2);
    mockPost.mockRejectedValue(new Error('Failed to fetch'));
    await flushPendingSync({ batchDelayMs: 0 });
    expect(Object.values(await statusMap()).every(s => s === 'pending')).toBe(true);
  });

  it('422 批含毒丸 → 二分隔离:仅毒丸 failed,其余 synced', async () => {
    await seed(4);
    mockPoison(['r3']);
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 3, failed: 1 });
    const statuses = await statusMap();
    expect(statuses.r3).toBe('failed');
    expect(statuses.r1).toBe('synced');
    expect(statuses.r2).toBe('synced');
    expect(statuses.r4).toBe('synced');
    // 整批 1 次 + 二分探测 4 次(复用整批结果,仅探 [r1,r2]/[r3,r4]/[r3]/[r4]) = 5 次
    expect(mockPost).toHaveBeenCalledTimes(5);
  });

  it('422 全部毒丸 → 多轮二分后全部 failed', async () => {
    await seed(4);
    mockPoison(['r1', 'r2', 'r3', 'r4']);
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 0, failed: 4 });
    const statuses = await statusMap();
    expect(Object.values(statuses).every(s => s === 'failed')).toBe(true);
    // 1(整批,复用) + 6(二分探测:[r1,r2]/[r1]/[r2]/[r3,r4]/[r3]/[r4]) = 7 次
    expect(mockPost).toHaveBeenCalledTimes(7);
  });

  it('探测预算耗尽 → 剩余留 pending,交由下轮冲刷收敛', async () => {
    await seed(4);
    // 预算 1:整批 422(调用1) + 探测 [r1,r2] 成功(调用2)后预算归零,
    // [r3,r4] 保持 pending;下轮冲刷(调用3)遇 429 中止,剩余仍 pending
    let calls = 0;
    mockPost.mockImplementation(async (_path: string, body: { records: { client_id: string }[] }) => {
      calls += 1;
      if (calls >= 3) throw rejectWithStatus(429);
      const ids = body.records.map(r => r.client_id);
      if (ids.includes('r3')) throw rejectWithStatus(422);
      return {};
    });
    const result = await flushPendingSync({ batchDelayMs: 0, maxProbesPerBatch: 1 });
    expect(result).toEqual({ synced: 2, failed: 0 });
    const statuses = await statusMap();
    expect(statuses.r1).toBe('synced');
    expect(statuses.r2).toBe('synced');
    expect(statuses.r3).toBe('pending');
    expect(statuses.r4).toBe('pending');
    expect(mockPost).toHaveBeenCalledTimes(3);
  });

  it('二分途中遇 429 → 中止隔离,剩余保持 pending', async () => {
    await seed(4);
    // 整批与右半 [r3,r4] 均含 r3:整批 422,右半 429 → 隔离中止
    mockPost.mockImplementation(async (_path: string, body: { records: { client_id: string }[] }) => {
      const ids = body.records.map(r => r.client_id);
      if (ids.length === 2 && ids.includes('r3')) throw rejectWithStatus(429);
      if (ids.includes('r3')) throw rejectWithStatus(422);
      return {};
    });
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 2, failed: 0 });
    const statuses = await statusMap();
    expect(statuses.r1).toBe('synced');
    expect(statuses.r2).toBe('synced');
    expect(statuses.r3).toBe('pending');
    expect(statuses.r4).toBe('pending');
  });

  it('未登录 → 不冲刷', async () => {
    await seed(2);
    useAuthStore.setState({ isAuthenticated: false, currentUser: null });
    const result = await flushPendingSync();
    expect(result).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('瞬态失败后指数退避:窗口内再次冲刷直接跳过', async () => {
    await seed(2);
    mockPost.mockRejectedValue(rejectWithStatus(429));
    await flushPendingSync({ batchDelayMs: 0 });
    expect(mockPost).toHaveBeenCalledTimes(1);
    // 窗口内第二次冲刷被退避拦截,不再消耗限流预算
    const second = await flushPendingSync({ batchDelayMs: 0 });
    expect(second).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(1);
    const statuses = await statusMap();
    expect(Object.values(statuses).every(s => s === 'pending')).toBe(true);
  });

  it('退避后一批成功 → 退避状态重置', async () => {
    await seed(2);
    mockPost.mockRejectedValueOnce(rejectWithStatus(429));
    await flushPendingSync({ batchDelayMs: 0 });
    __resetSyncStateForTests(); // 模拟退避窗口过后
    mockPost.mockResolvedValue({});
    const result = await flushPendingSync({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 2, failed: 0 });
    // 退避已重置,后续冲刷不会再被拦截
    await seed(2); // bulkPut 覆盖回 pending
    const again = await flushPendingSync({ batchDelayMs: 0 });
    expect(again).toEqual({ synced: 2, failed: 0 });
  });

  it('上报携带本地 errorGenes；无基因的记录 data 不含 errorGenes', async () => {
    await seed(2);
    await db.errorGenes.add({
      id: 'r1-gene-0', recordId: 'r1', category: 'concept-forgotten',
      knowledgePoint: '二叉树遍历', reason: '混淆', confidence: 0.7,
      suggestion: '复习', createdAt: 111,
    });
    mockPost.mockResolvedValue({});

    await flushPendingSync({ batchDelayMs: 0 });
    const body = mockPost.mock.calls.at(0)?.[1] as {
      records: { client_id: string; data: Record<string, unknown> }[];
    };
    const r1 = body.records.find(r => r.client_id === 'r1');
    const r2 = body.records.find(r => r.client_id === 'r2');
    expect(r1?.data.errorGenes).toEqual([{
      id: 'r1-gene-0', category: 'concept-forgotten', knowledgePoint: '二叉树遍历',
      reason: '混淆', confidence: 0.7, suggestion: '复习', createdAt: 111,
    }]);
    expect(r2?.data.errorGenes).toBeUndefined();
  });

  it('冲刷顺带重试删除墓碑：成功清除，失败保留', async () => {
    recordDeletedRecord('u1', 'gone');
    recordDeletedRecord('u1', 'stuck');
    mockDelete.mockImplementation((path: string) =>
      path.endsWith('/gone') ? Promise.resolve({ ok: true }) : Promise.reject(new Error('offline')),
    );
    await seed(1);
    mockPost.mockResolvedValue({});

    await flushPendingSync({ batchDelayMs: 0 });
    expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/gone');
    expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/stuck');
    expect(getDeletedRecordIds('u1')).toEqual(['stuck']);
  });
});
