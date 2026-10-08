import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import type { User } from '@/types';
import {
  getQueuedEntityDeletes,
  pullEntities,
  queueEntityDelete,
  __clearQueuedEntityDeletesForTests,
  __resetEntitySyncStateForTests,
} from '../entitySync';

const { mockGet, mockPost } = vi.hoisted(() => ({ mockGet: vi.fn(), mockPost: vi.fn() }));
vi.mock('@/services/api', () => ({ api: { get: mockGet, post: mockPost } }));

const PULL_THROTTLE_KEY = 'daytrack-entity-pull-last-at';

function login(): void {
  useAuthStore.setState({
    isAuthenticated: true,
    currentUser: { id: 'u1' } as unknown as User,
  });
}

async function clearAllTables(): Promise<void> {
  await Promise.all([
    db.weakPlans.clear(),
    db.questionNotes.clear(),
    db.questionMarks.clear(),
  ]);
}

describe('entitySync 异常路径', () => {
  beforeEach(async () => {
    mockGet.mockReset();
    mockPost.mockReset();
    localStorage.clear();
    await clearAllTables();
    __resetEntitySyncStateForTests();
    login();
  });

  it('整批 4xx(body_rejected)按毒丸终态置 failed，不无限重试', async () => {
    await db.questionNotes.put({
      id: 'n1', questionId: 'q1', userId: 'u1', content: 'x', createdAt: 1, updatedAt: 2, syncStatus: 'pending',
    });
    mockPost.mockRejectedValue(Object.assign(new Error('payload too large'), { status: 413 }));

    const result = await flushPendingEntitiesSilent();
    expect(result).toEqual({ synced: 0, failed: 1 });
    expect((await db.questionNotes.get('n1'))?.syncStatus).toBe('failed');
  });

  it('删除墓碑上报失败(网络错)时保留队列，下轮重试', async () => {
    queueEntityDelete('u1', 'question_mark', 'm1', 123);
    mockPost.mockRejectedValue(new Error('network down'));

    await flushPendingEntitiesSilent();
    expect(getQueuedEntityDeletes('u1')).toEqual([{ type: 'question_mark', id: 'm1', at: 123 }]);
  });

  it('下行游标按类型持久化，续拉从游标之后开始', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/weak_plan')) {
        return Promise.resolve({
          items: [{ id: 7, client_id: 'p1', updated_at: 100, deleted: false, payload: { phase: 'learning' } }],
          has_more: false,
          last_id: 7,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    await pullEntities({ force: true });
    expect(mockGet).toHaveBeenCalledWith('/api/sync/entities/weak_plan?after_id=0&limit=200');

    // 第二次拉取：weak_plan 从游标 7 续拉
    mockGet.mockClear();
    await pullEntities({ force: true });
    expect(mockGet).toHaveBeenCalledWith('/api/sync/entities/weak_plan?after_id=7&limit=200');
  });

  it('页数预算内未拉尽时不写节流戳，下轮从游标续拉直至拉尽', async () => {
    // weak_plan 持续 has_more，计数器控制第 4 页后拉尽
    let page = 0;
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/sync/entities/weak_plan')) {
        page += 1;
        return Promise.resolve({
          items: [{ id: page, client_id: `p-${page}`, updated_at: 100 + page, deleted: false, payload: {} }],
          has_more: page < 4,
          last_id: page,
        });
      }
      return Promise.resolve({ items: [], has_more: false, last_id: 0 });
    });

    // 第一轮：每类型最多 2 页，weak_plan 未拉尽 → 不写节流戳
    await pullEntities({ force: true });
    expect(localStorage.getItem(PULL_THROTTLE_KEY)).toBeNull();
    expect(page).toBe(2);
    expect(await db.weakPlans.count()).toBe(2);

    // 第二轮：从游标 2 续拉，拉尽后写节流戳
    await pullEntities({ force: true });
    expect(localStorage.getItem(PULL_THROTTLE_KEY)).not.toBeNull();
    expect(page).toBe(4);
    expect(await db.weakPlans.count()).toBe(4);
  });
});

/** 绕过指数退避窗直接冲刷（测试辅助） */
async function flushPendingEntitiesSilent(): Promise<{ synced: number; failed: number } | null> {
  const mod = await import('../entitySync');
  __resetEntitySyncStateForTests();
  return mod.flushPendingEntities({ batchDelayMs: 0 });
}

describe('清理辅助', () => {
  it('__clearQueuedEntityDeletesForTests 清空指定用户队列', () => {
    queueEntityDelete('u1', 'weak_plan', 'p1', 1);
    __clearQueuedEntityDeletesForTests('u1');
    expect(getQueuedEntityDeletes('u1')).toEqual([]);
  });
});
