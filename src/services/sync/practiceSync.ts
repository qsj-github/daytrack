import { db } from '@/lib/db';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { toSyncPayload } from './syncPayload';
import { purgeDeletedRecordsFromCloud } from './practiceDelete';
import { flushPendingEntities, resetEntityFailedToPending } from './entitySync';
import type { PracticeRecord } from '@/types';

const BATCH_SIZE = 100;         // 服务端 SyncRequest 单次上限
const BATCH_INTERVAL_MS = 6500; // 服务端 sync 限流 10 次/60s
const MAX_BATCHES_PER_FLUSH = 10;
const MAX_PROBES_PER_BATCH = 12; // 单批毒丸二分的探测请求预算(与服务端限流共用窗口)
const MAX_BACKOFF_MS = 10 * 60 * 1000; // 瞬态失败退避上限 10 分钟

export interface SyncStats {
  pending: number;
  failed: number;
}

let flushing = false;
// 连续瞬态失败的指数退避:429/网络错时立即重试只会继续失败,
// 退避时间窗内的冲刷请求直接跳过,由下一轮定时器再试
let backoffUntil = 0;
let consecutiveTransient = 0;

/** 当前用户名下的待同步/失败计数(Profile 页展示用) */
export async function getSyncStats(): Promise<SyncStats> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  const [pending, failed] = await Promise.all([
    db.practiceRecords.where('syncStatus').equals('pending').and(r => r.userId === userId).count(),
    db.practiceRecords.where('syncStatus').equals('failed').and(r => r.userId === userId).count(),
  ]);
  return { pending, failed };
}

type PostResult = 'synced' | 'failed' | 'transient';

/**
 * 上报一批记录。
 * 'failed' 仅代表请求体不可重试(422/413/400 等,与记录内容相关);
 * 'transient' = 429 限流 / 401/403 会话失效 / 网络错误 / 5xx,
 * 与记录内容无关,重试同一批大概率同样失败,应保持 pending。
 */
async function postRecords(records: PracticeRecord[]): Promise<PostResult> {
  try {
    // 错因标签随行：查询每条记录的本地 errorGenes 一并上报（服务端仅对既有行补写 genes）
    const payloads = await Promise.all(
      records.map(async r =>
        toSyncPayload(r, await db.errorGenes.where('recordId').equals(r.id).toArray()),
      ),
    );
    await api.post('/api/sync/practice', { records: payloads });
  } catch (err) {
    const status = (err as { status?: number }).status;
    const permanent4xx =
      typeof status === 'number' &&
      status >= 400 && status < 500 &&
      status !== 401 && status !== 403 && status !== 429;
    return permanent4xx ? 'failed' : 'transient';
  }
  return 'synced';
}

async function markRecords(records: PracticeRecord[], status: 'synced' | 'failed'): Promise<void> {
  await Promise.all(records.map(r => db.practiceRecords.update(r.id, { syncStatus: status })));
}

interface IsolateCounts {
  synced: number;
  failed: number;
  pending: number;
}

/**
 * 对 4xx 批次二分隔离毒丸记录:对半上报,成功半置 synced,失败半继续二分,
 * 单片 4xx 即定位到具体记录置 failed(服务端 SyncRequest 是整批校验,
 * 一条非法记录会导致整批 422,二分是唯一不动服务端契约的隔离手段)。
 *
 * 预算耗尽或遇瞬态(429/401/网络错)即中止并把剩余保持 pending——
 * 瞬态意味着继续探测只会继续失败;预算外的剩余由冲刷循环下一轮迭代
 * (新预算)继续收敛。每次探测都计入服务端限流窗口,故预算必须有限。
 */
async function isolatePoisonRecords(
  records: PracticeRecord[],
  budget: { left: number },
  knownResult?: PostResult,
): Promise<IsolateCounts> {
  if (records.length === 0) return { synced: 0, failed: 0, pending: 0 };
  if (budget.left <= 0) return { synced: 0, failed: 0, pending: records.length };

  // 调用方(冲刷循环)刚探过整批时复用其结果,不为同一批重复消耗限流预算
  let result: PostResult;
  if (knownResult) {
    result = knownResult;
  } else {
    budget.left -= 1;
    result = await postRecords(records);
  }
  if (result === 'synced') {
    await markRecords(records, 'synced');
    return { synced: records.length, failed: 0, pending: 0 };
  }
  if (result === 'transient') {
    budget.left = 0; // 瞬态:中止其余分支,剩余保持 pending
    return { synced: 0, failed: 0, pending: records.length };
  }
  if (records.length === 1) {
    await markRecords(records, 'failed');
    return { synced: 0, failed: 1, pending: 0 };
  }

  const mid = Math.ceil(records.length / 2);
  const left = await isolatePoisonRecords(records.slice(0, mid), budget);
  const right = await isolatePoisonRecords(records.slice(mid), budget);
  return {
    synced: left.synced + right.synced,
    failed: left.failed + right.failed,
    pending: left.pending + right.pending,
  };
}

/**
 * 把 pending 状态的练习记录分批上报服务端(outbox 冲刷)。
 *
 * 只冲刷当前登录用户名下的记录:未登录期间产生的(userId='main')记录在用户
 * 确认合并归属之前不上传,避免错挂到其他账号。服务端按 client_id 幂等去重。
 * 失败语义:429/401/403/网络/5xx = 瞬态,保持 pending 等下轮;其余 4xx =
 * 请求体问题,二分隔离后仅毒丸单条置 failed。未登录或已有冲刷在进行时返回 null。
 */
export async function flushPendingSync(
  opts?: { batchDelayMs?: number; maxProbesPerBatch?: number },
): Promise<{ synced: number; failed: number } | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || flushing) return null;
  if (Date.now() < backoffUntil) return null;
  const userId = String(currentUser.id);
  const batchDelayMs = opts?.batchDelayMs ?? BATCH_INTERVAL_MS;
  const maxProbesPerBatch = opts?.maxProbesPerBatch ?? MAX_PROBES_PER_BATCH;

  // 跨 tab 锁:多个标签页共享同一 IndexedDB,并发冲刷会重复消耗限流窗口
  // (429 → 瞬态中止)。Web Locks ifAvailable 只让一个 tab 执行;不支持的
  // 浏览器回退到模块级 flushing 标志(仅本 tab 内互斥)。
  flushing = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return await navigator.locks.request(
        'daytrack-sync-flush',
        { ifAvailable: true },
        async (lock) => (lock ? doFlush(userId, batchDelayMs, maxProbesPerBatch) : null),
      );
    }
    return await doFlush(userId, batchDelayMs, maxProbesPerBatch);
  } finally {
    flushing = false;
  }
}

async function doFlush(
  userId: string,
  batchDelayMs: number,
  maxProbesPerBatch: number,
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  try {
    // 顺带重试删除墓碑（本地删除的服务端副本清除），离线失败留待下轮
    await purgeDeletedRecordsFromCloud(userId);
    for (let i = 0; i < MAX_BATCHES_PER_FLUSH; i++) {
      const batch = await db.practiceRecords
        .where('syncStatus').equals('pending')
        .and(r => r.userId === userId)
        .limit(BATCH_SIZE)
        .toArray();
      if (batch.length === 0) break;

      const result = await postRecords(batch);
      if (result === 'synced') {
        await markRecords(batch, 'synced');
        synced += batch.length;
      } else if (result === 'failed') {
        // 请求体不可重试:二分隔离毒丸(复用刚探测的整批结果),其余照常上报;
        // 预算外剩余由下轮迭代收敛
        const isolated = await isolatePoisonRecords(batch, { left: maxProbesPerBatch }, result);
        synced += isolated.synced;
        failed += isolated.failed;
      } else {
        // 429 限流 / 会话失效 / 网络错误 / 5xx:瞬态,保持 pending,本轮中止;
        // 按连续失败次数指数退避(3s → 6s → ... → 10min 封顶)
        consecutiveTransient += 1;
        backoffUntil = Date.now() + Math.min(3000 * 2 ** (consecutiveTransient - 1), MAX_BACKOFF_MS);
        break;
      }

      const remaining = await db.practiceRecords
        .where('syncStatus').equals('pending')
        .and(r => r.userId === userId)
        .limit(1)
        .count();
      if (remaining === 0) break;
      await sleep(batchDelayMs);
    }
  } finally {
    // 任一批成功或全部冲刷完毕即重置退避
    if (synced > 0) {
      consecutiveTransient = 0;
      backoffUntil = 0;
    }
  }
  return { synced, failed };
}

/** 将 failed 记录重置为 pending(Profile 手动重试入口)。手动重试绕过瞬态退避窗口;
 *  可变学习实体(weakPlans/notes/marks)的 failed 一并重置,复用同一入口 */
export async function retryFailedSync(): Promise<void> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  await db.practiceRecords
    .where('syncStatus').equals('failed')
    .and(r => r.userId === userId)
    .modify({ syncStatus: 'pending' });
  await resetEntityFailedToPending();
  consecutiveTransient = 0;
  backoffUntil = 0;
  await flushPendingSync();
  // await 而非 void：调用方（SyncStatusCard「立即同步」）需要在实体冲刷完成后再拉取，
  // void 触发会因 entitySync 的 flushing 防重入让后续 await 变成 no-op
  await flushPendingEntities();
}

/** 仅供测试:重置模块级冲刷/退避状态(测试间状态隔离) */
export function __resetSyncStateForTests(): void {
  flushing = false;
  backoffUntil = 0;
  consecutiveTransient = 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
