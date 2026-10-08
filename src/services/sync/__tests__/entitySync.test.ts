import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import type { User, WeaknessPlan } from '@/types';
import {
  clearQueuedEntityDelete,
  entityVersion,
  flushPendingEntities,
  getEntitySyncStats,
  getQueuedEntityDeletes,
  pullEntities,
  queueEntityDelete,
  __clearQueuedEntityDeletesForTests,
  __resetEntitySyncStateForTests,
} from '../entitySync';

const { mockGet, mockPost } = vi.hoisted(() => ({ mockGet: vi.fn(), mockPost: vi.fn() }));
vi.mock('@/services/api', () => ({ api: { get: mockGet, post: mockPost } }));

const PULL_THROTTLE_KEY = 'daytrack-entity-pull-last-at';

function login(userId = 'u1'): void {
  useAuthStore.setState({
    isAuthenticated: true,
    currentUser: { id: userId } as unknown as User,
  });
}

function logout(): void {
  useAuthStore.setState({ isAuthenticated: false, currentUser: null });
}

function makePlan(overrides: Partial<WeaknessPlan> = {}): WeaknessPlan {
  return {
    id: 'u1:ds-二叉树-concept-forgotten',
    userId: 'u1',
    subject: '数据结构',
    knowledgePoint: '二叉树',
    errorCategory: 'concept-forgotten',
    phase: 'learning',
    mastery: 40,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds: ['r1'],
    practiceCount: 1,
    correctCount: 0,
    detectedAt: 1000,
    lastPracticedAt: 2000,
    nextReviewAt: 3000,
    updatedAt: 2000,
    syncStatus: 'pending',
    ...overrides,
  };
}

async function clearAllTables(): Promise<void> {
  await Promise.all([
    db.weakPlans.clear(),
    db.questionNotes.clear(),
    db.questionMarks.clear(),
  ]);
}

describe('entityVersion 版本戳', () => {
  it('updatedAt 优先，退化为 createdAt，再退化为 0', () => {
    expect(entityVersion({ updatedAt: 5, createdAt: 3 })).toBe(5);
    expect(entityVersion({ createdAt: 3 })).toBe(3);
    expect(entityVersion({})).toBe(0);
  });
});

describe('flushPendingEntities 上行冲刷', () => {
  beforeEach(async () => {
    mockGet.mockReset();
    mockPost.mockReset();
    localStorage.clear();
    await clearAllTables();
    __resetEntitySyncStateForTests();
    login();
  });

  it('pending 实体分类型上报并置 synced，载荷不含 syncStatus', async () => {
    await db.weakPlans.put(makePlan());
    await db.questionNotes.put({
      id: 'n1', questionId: 'q1', userId: 'u1', content: '笔记', createdAt: 1, updatedAt: 2, syncStatus: 'pending',
    });
    await db.questionMarks.put({
      id: 'u1-q1-bookmark', questionId: 'q1', userId: 'u1', type: 'bookmark', subject: '数据结构',
      createdAt: 5, syncStatus: 'pending',
    });
    mockPost.mockResolvedValue({ results: [] });

    const result = await flushPendingEntities({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 3, failed: 0 });
    expect(mockPost).toHaveBeenCalledTimes(3); // 三个类型各一笔上行，无删除队列不发 /delete

    const urls = mockPost.mock.calls.map(c => c[0]);
    expect(urls).toContain('/api/sync/entities/weak_plan');
    expect(urls).toContain('/api/sync/entities/question_note');
    expect(urls).toContain('/api/sync/entities/question_mark');

    const planCall = mockPost.mock.calls.find(c => c[0] === '/api/sync/entities/weak_plan')!;
    const item = planCall[1].items[0];
    expect(item.client_id).toBe('u1:ds-二叉树-concept-forgotten');
    expect(item.updated_at).toBe(2000);
    expect(item.payload.syncStatus).toBeUndefined();
    expect(item.payload.phase).toBe('learning');

    expect((await db.weakPlans.get('u1:ds-二叉树-concept-forgotten'))?.syncStatus).toBe('synced');
    expect((await db.questionNotes.get('n1'))?.syncStatus).toBe('synced');
    expect((await db.questionMarks.get('u1-q1-bookmark'))?.syncStatus).toBe('synced');
  });

  it('服务端逐条裁决：invalid 置 failed，其余置 synced', async () => {
    await db.weakPlans.put(makePlan({ id: 'p-ok' }));
    await db.weakPlans.put(makePlan({ id: 'p-bad', userId: 'u1' }));
    mockPost.mockResolvedValue({
      results: [
        { client_id: 'p-ok', status: 'accepted' },
        { client_id: 'p-bad', status: 'invalid', reason: 'payload too large' },
      ],
    });

    const result = await flushPendingEntities({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 1, failed: 1 });
    expect((await db.weakPlans.get('p-ok'))?.syncStatus).toBe('synced');
    expect((await db.weakPlans.get('p-bad'))?.syncStatus).toBe('failed');
  });

  it('瞬态失败(429)保持 pending，中止本轮', async () => {
    await db.weakPlans.put(makePlan());
    mockPost.mockRejectedValue(Object.assign(new Error('rate limited'), { status: 429 }));

    const result = await flushPendingEntities({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 0, failed: 0 });
    expect((await db.weakPlans.get('u1:ds-二叉树-concept-forgotten'))?.syncStatus).toBe('pending');
  });

  it('冲刷中 Dexie 本地异常静默容错：不向上抛出为 unhandled rejection', async () => {
    await db.weakPlans.put(makePlan());
    mockPost.mockResolvedValue({
      results: [{ client_id: 'u1:ds-二叉树-concept-forgotten', status: 'accepted' }],
    });
    const updateSpy = vi.spyOn(db.weakPlans, 'update').mockRejectedValue(new Error('quota exceeded'));
    try {
      await expect(flushPendingEntities({ batchDelayMs: 0 })).resolves.toEqual({ synced: 0, failed: 0 });
      // 服务端已 accepted 但本地未落定 → 保持 pending，下轮幂等重推
      expect((await db.weakPlans.get('u1:ds-二叉树-concept-forgotten'))?.syncStatus).toBe('pending');
    } finally {
      updateSpy.mockRestore();
    }
  });

  it('退避窗口内的立即重试被跳过', async () => {
    await db.weakPlans.put(makePlan());
    mockPost.mockRejectedValue(Object.assign(new Error('rate limited'), { status: 429 }));

    const result = await flushPendingEntities({ batchDelayMs: 0 });
    expect(result).toEqual({ synced: 0, failed: 0 });
    // 退避窗口内的立即重试被跳过
    expect(await flushPendingEntities({ batchDelayMs: 0 })).toBeNull();
  });

  it('删除墓碑随冲刷传播，成功后出队', async () => {
    queueEntityDelete('u1', 'question_note', 'n-gone', 999);
    mockPost.mockResolvedValue({ results: [] });

    await flushPendingEntities({ batchDelayMs: 0 });
    const deleteCall = mockPost.mock.calls.find(c => c[0] === '/api/sync/entities/question_note/delete');
    expect(deleteCall).toBeTruthy();
    expect(deleteCall![1].items).toEqual([{ client_id: 'n-gone', updated_at: 999, payload: {} }]);
    expect(getQueuedEntityDeletes('u1')).toEqual([]);
  });

  it('未登录或 userId=main 时不冲刷', async () => {
    logout();
    expect(await flushPendingEntities()).toBeNull();

    login('main');
    await db.weakPlans.put(makePlan({ userId: 'main', id: 'main:p' }));
    mockPost.mockClear();
    expect(await flushPendingEntities({ batchDelayMs: 0 })).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('getEntitySyncStats 汇总三类实体的 pending/failed', async () => {
    await db.weakPlans.put(makePlan({ id: 'p1' }));
    await db.weakPlans.put(makePlan({ id: 'p2', syncStatus: 'failed' }));
    await db.questionNotes.put({
      id: 'n1', questionId: 'q1', userId: 'u1', content: '', createdAt: 1, updatedAt: 2, syncStatus: 'pending',
    });
    // 他人名下的不计入
    await db.weakPlans.put(makePlan({ id: 'p3', userId: 'u2' }));

    expect(await getEntitySyncStats()).toEqual({ pending: 2, failed: 1 });
  });
});

describe('pullEntities 下行拉取', () => {
  beforeEach(async () => {
    mockGet.mockReset();
    mockPost.mockReset();
    localStorage.clear();
    await clearAllTables();
    __resetEntitySyncStateForTests();
    login();
  });

  it('本地缺失的行插入为 synced，userId 覆盖为当前账号', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/weak_plan')) {
        return Promise.resolve({
          items: [{
            id: 1, client_id: 'p-remote', updated_at: 5000, deleted: false,
            payload: { phase: 'practicing', mastery: 60, userId: 'stale-user', syncStatus: 'pending' },
          }],
          has_more: false,
          last_id: 1,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    const applied = await pullEntities({ force: true });
    expect(applied).toBe(1);
    const row = await db.weakPlans.get('p-remote');
    expect(row?.syncStatus).toBe('synced');
    expect(row?.userId).toBe('u1');
    expect(row?.mastery).toBe(60);
  });

  it('本地版本更新时不被服务端旧行覆盖', async () => {
    await db.questionNotes.put({
      id: 'n1', questionId: 'q1', userId: 'u1', content: '本地新笔记', createdAt: 1, updatedAt: 9000, syncStatus: 'synced',
    });
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/question_note')) {
        return Promise.resolve({
          items: [{ id: 1, client_id: 'n1', updated_at: 2000, deleted: false, payload: { content: '云端旧笔记' } }],
          has_more: false,
          last_id: 1,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    expect(await pullEntities({ force: true })).toBe(0);
    expect((await db.questionNotes.get('n1'))?.content).toBe('本地新笔记');
    // 本地更新却已标记 synced 属时序异常：防御性置回 pending 重推，让服务端按 LWW 恢复为本地新版本
    expect((await db.questionNotes.get('n1'))?.syncStatus).toBe('pending');
  });

  it('服务端更新版本覆盖本地旧行', async () => {
    await db.questionNotes.put({
      id: 'n1', questionId: 'q1', userId: 'u1', content: '本地旧笔记', createdAt: 1, updatedAt: 1000, syncStatus: 'synced',
    });
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/question_note')) {
        return Promise.resolve({
          items: [{ id: 1, client_id: 'n1', updated_at: 8000, deleted: false, payload: { content: '云端新笔记', createdAt: 1 } }],
          has_more: false,
          last_id: 1,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    expect(await pullEntities({ force: true })).toBe(1);
    const row = await db.questionNotes.get('n1');
    expect(row?.content).toBe('云端新笔记');
    expect(row?.syncStatus).toBe('synced');
  });

  it('墓碑行删除本地已删实体的远端副本；本地较新时保持并置回 pending', async () => {
    await db.questionNotes.put({
      id: 'n-old', questionId: 'q1', userId: 'u1', content: '旧笔记', createdAt: 1, updatedAt: 1000, syncStatus: 'synced',
    });
    await db.questionNotes.put({
      id: 'n-new', questionId: 'q2', userId: 'u1', content: '墓碑后本端又编辑', createdAt: 1, updatedAt: 9000, syncStatus: 'synced',
    });
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/question_note')) {
        return Promise.resolve({
          items: [
            { id: 1, client_id: 'n-old', updated_at: 5000, deleted: true, payload: {} },
            { id: 2, client_id: 'n-new', updated_at: 5000, deleted: true, payload: {} },
          ],
          has_more: false,
          last_id: 2,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    await pullEntities({ force: true });
    // 本地旧行被墓碑删除
    expect(await db.questionNotes.get('n-old')).toBeUndefined();
    // 本地版本更新于墓碑 → 保留并置回 pending（重推后服务端按 LWW 复活）
    const kept = await db.questionNotes.get('n-new');
    expect(kept?.syncStatus).toBe('pending');
    expect(kept?.content).toBe('墓碑后本端又编辑');
  });

  it('1h 节流：未 force 时跳过，force 绕过', async () => {
    localStorage.setItem(PULL_THROTTLE_KEY, String(Date.now()));
    mockGet.mockResolvedValue({ items: [], has_more: false, last_id: 0 });

    expect(await pullEntities()).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();

    expect(await pullEntities({ force: true })).toBe(0);
    expect(mockGet).toHaveBeenCalled();
  });

  it('未登录或 userId=main 时不拉取', async () => {
    logout();
    expect(await pullEntities({ force: true })).toBeNull();

    login('main');
    mockGet.mockClear();
    expect(await pullEntities({ force: true })).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('拉取中 Dexie 本地异常静默容错：不向上抛出为 unhandled rejection', async () => {
    mockGet.mockResolvedValue({ items: [], has_more: false, last_id: 0 });
    const txSpy = vi.spyOn(db, 'transaction').mockRejectedValue(new Error('db closed by upgrade'));
    try {
      await expect(pullEntities({ force: true })).resolves.toBe(0);
      expect(mockGet).toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('删除墓碑队列', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('入队幂等、清除精准、坏数据容错', () => {
    queueEntityDelete('u1', 'weak_plan', 'p1', 100);
    queueEntityDelete('u1', 'weak_plan', 'p1', 200); // 同 id 重入队覆盖时间戳
    queueEntityDelete('u1', 'question_mark', 'm1', 300);
    expect(getQueuedEntityDeletes('u1')).toEqual([
      { type: 'weak_plan', id: 'p1', at: 200 },
      { type: 'question_mark', id: 'm1', at: 300 },
    ]);

    clearQueuedEntityDelete('u1', 'weak_plan', 'p1');
    expect(getQueuedEntityDeletes('u1')).toEqual([{ type: 'question_mark', id: 'm1', at: 300 }]);

    localStorage.setItem('daytrack-entity-deleted:u1', '{broken json');
    expect(getQueuedEntityDeletes('u1')).toEqual([]);
    __clearQueuedEntityDeletesForTests('u1');
  });
});
