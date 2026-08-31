import { db } from '@/lib/db';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { toSyncPayload } from './syncPayload';

const BATCH_SIZE = 100;         // 服务端 SyncRequest 单次上限
const BATCH_INTERVAL_MS = 6500; // 服务端 sync 限流 10 次/60s
const MAX_BATCHES_PER_FLUSH = 10;

export interface SyncStats {
  pending: number;
  failed: number;
}

let flushing = false;

/** 当前用户名下的待同步/失败计数(Profile 页展示用) */
export async function getSyncStats(): Promise<SyncStats> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  const [pending, failed] = await Promise.all([
    db.practiceRecords.where('syncStatus').equals('pending').and(r => r.userId === userId).count(),
    db.practiceRecords.where('syncStatus').equals('failed').and(r => r.userId === userId).count(),
  ]);
  return { pending, failed };
}

/**
 * 把 pending 状态的练习记录分批上报服务端(outbox 冲刷)。
 *
 * 只冲刷当前登录用户名下的记录:未登录期间产生的(userId='main')记录在用户
 * 确认合并归属之前不上传,避免错挂到其他账号。服务端按 client_id 幂等去重,
 * 网络错误/5xx 保持 pending 等下轮,401/403 中止本轮,其余 4xx 标记 failed。
 * 未登录或已有冲刷在进行时返回 null。
 */
export async function flushPendingSync(): Promise<{ synced: number; failed: number } | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || flushing) return null;
  const userId = String(currentUser.id);

  flushing = true;
  let synced = 0;
  let failed = 0;
  try {
    for (let i = 0; i < MAX_BATCHES_PER_FLUSH; i++) {
      const batch = await db.practiceRecords
        .where('syncStatus').equals('pending')
        .and(r => r.userId === userId)
        .limit(BATCH_SIZE)
        .toArray();
      if (batch.length === 0) break;

      try {
        await api.post('/api/sync/practice', { records: batch.map(toSyncPayload) });
        await Promise.all(batch.map(r => db.practiceRecords.update(r.id, { syncStatus: 'synced' })));
        synced += batch.length;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 401 || status === 403) {
          // 会话失效且刷新已重试过:留下次冲刷处理,本轮立即中止
          break;
        }
        if (typeof status === 'number' && status >= 400 && status < 500) {
          // 请求体不可重试(校验失败等):标记 failed 待人工排查/手动重试
          await Promise.all(batch.map(r => db.practiceRecords.update(r.id, { syncStatus: 'failed' })));
          failed += batch.length;
          continue;
        }
        // 网络错误/5xx:保持 pending,等下一轮触发
        break;
      }

      const remaining = await db.practiceRecords
        .where('syncStatus').equals('pending')
        .and(r => r.userId === userId)
        .limit(1)
        .count();
      if (remaining === 0) break;
      await sleep(BATCH_INTERVAL_MS);
    }
  } finally {
    flushing = false;
  }
  return { synced, failed };
}

/** 将 failed 记录重置为 pending(Profile 手动重试入口) */
export async function retryFailedSync(): Promise<void> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  await db.practiceRecords
    .where('syncStatus').equals('failed')
    .and(r => r.userId === userId)
    .modify({ syncStatus: 'pending' });
  await flushPendingSync();
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
