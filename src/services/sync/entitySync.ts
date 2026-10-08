import type { Table } from 'dexie';
import { db } from '@/lib/db';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * 可变学习实体跨端同步：补弱计划（weakPlans）/ 题目笔记（questionNotes）/ 题目标记（questionMarks）。
 *
 * 与 practiceRecords（纯追加、"本地权威只补缺"）不同，这三类是可变实体（会被更新与删除）：
 * - 冲突裁决走 LWW：以实体版本戳（updatedAt，标记复用 createdAt）新者胜；服务端以
 *   client_updated_at 兜底拒绝迟到的旧写入（stale），拉取端按 updated_at 收敛，不回环覆盖；
 * - 删除为软墓碑：本地删除先入 localStorage 队列，冲刷时批量上报 /delete，服务端落墓碑行，
 *   其他设备拉取到墓碑后删本地行；晚于墓碑的编辑可复活该行（典型场景：取消收藏后重新收藏）；
 * - 上行/删除与练习记录共用 sync_user 限流（10 次/60s），下行共用 sync_pull（10 次/60s），
 *   冲刷/拉取循环自带分批与页数预算，不挤爆共享窗口。
 * 失败语义与 practiceSync 一致：429/401/403/网络/5xx = 瞬态保持 pending，指数退避；
 * 服务端对实体为逐条校验返回（invalid 不拖累同批），无需毒丸二分。
 */

export type SyncEntityType = 'weak_plan' | 'question_note' | 'question_mark';
type EntitySyncStatus = 'pending' | 'synced' | 'failed';

/** 三类实体的公共同步字段（结构性最小集，业务字段留在各自类型里） */
interface SyncableEntity {
  id: string;
  userId: string;
  createdAt?: number;
  updatedAt?: number;
  syncStatus?: EntitySyncStatus;
}

const BATCH_SIZE = 100;               // 服务端单批上限
const BATCH_INTERVAL_MS = 6500;       // 服务端 sync_user 限流 10 次/60s
const MAX_BATCHES_PER_TYPE = 5;
const MAX_DELETE_ITEMS_PER_TYPE = 20; // 删除低频，每类型单轮一笔请求足够
const MAX_BACKOFF_MS = 10 * 60 * 1000;
const PULL_PAGE_SIZE = 200;
const PULL_THROTTLE_MS = 60 * 60 * 1000; // 实体是活跃编辑对象，1h 节流（练习历史为 24h）
const MAX_PAGES_PER_TYPE_PER_RUN = 2;    // 与练习记录下行共用 sync_pull 预算，留余量
const TOMBSTONE_MAX = 200;               // 删除是低频操作，上限防无界增长

const PULL_THROTTLE_KEY = 'daytrack-entity-pull-last-at';

const ENTITY_TABLES: Record<SyncEntityType, Table<SyncableEntity, string>> = {
  weak_plan: db.weakPlans as unknown as Table<SyncableEntity, string>,
  question_note: db.questionNotes as unknown as Table<SyncableEntity, string>,
  question_mark: db.questionMarks as unknown as Table<SyncableEntity, string>,
};

let flushing = false;
let pulling = false;
let backoffUntil = 0;
let consecutiveTransient = 0;

/** 实体版本戳：LWW 冲突裁决依据（计划用 updatedAt，标记退化为 createdAt） */
export function entityVersion(e: { updatedAt?: number; createdAt?: number }): number {
  return e.updatedAt ?? e.createdAt ?? 0;
}

// ──────────────────── 删除墓碑队列（本地删除 → 服务端墓碑） ────────────────────

interface QueuedEntityDelete {
  type: SyncEntityType;
  id: string;
  at: number; // 删除时刻（客户端时钟），参与 LWW 裁决
}

function tombstoneKey(userId: string): string {
  return `daytrack-entity-deleted:${userId}`;
}

export function getQueuedEntityDeletes(userId: string): QueuedEntityDelete[] {
  try {
    const raw = localStorage.getItem(tombstoneKey(userId));
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (x): x is QueuedEntityDelete =>
        !!x && typeof x === 'object' &&
        typeof x.id === 'string' && typeof x.at === 'number' &&
        (x.type === 'weak_plan' || x.type === 'question_note' || x.type === 'question_mark'),
    );
  } catch {
    return [];
  }
}

function setQueuedEntityDeletes(userId: string, items: QueuedEntityDelete[]): void {
  localStorage.setItem(tombstoneKey(userId), JSON.stringify(items.slice(-TOMBSTONE_MAX)));
}

/** 本地实体已删除：入墓碑队列待上行传播（幂等；'main' 名下数据不上云，由调用方判断） */
export function queueEntityDelete(userId: string, type: SyncEntityType, clientId: string, deletedAt: number): void {
  const items = getQueuedEntityDeletes(userId).filter(x => !(x.type === type && x.id === clientId));
  items.push({ type, id: clientId, at: deletedAt });
  setQueuedEntityDeletes(userId, items);
}

/** 撤销删除时清除墓碑（配合实体置回 pending 重推；即使漏清，服务端 LWW 也会拒绝迟到的删除） */
export function clearQueuedEntityDelete(userId: string, type: SyncEntityType, clientId: string): void {
  setQueuedEntityDeletes(
    userId,
    getQueuedEntityDeletes(userId).filter(x => !(x.type === type && x.id === clientId)),
  );
}

/** 测试专用：清空指定用户墓碑队列 */
export function __clearQueuedEntityDeletesForTests(userId: string): void {
  localStorage.removeItem(tombstoneKey(userId));
}

// ──────────────────── 上行冲刷（outbox） ────────────────────

export interface SyncStats {
  pending: number;
  failed: number;
}

/** 当前用户名下三类实体的待同步/失败计数（Profile 页展示用） */
export async function getEntitySyncStats(): Promise<SyncStats> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  let pending = 0;
  let failed = 0;
  for (const table of Object.values(ENTITY_TABLES)) {
    pending += await table.where('syncStatus').equals('pending').and(r => r.userId === userId).count();
    failed += await table.where('syncStatus').equals('failed').and(r => r.userId === userId).count();
  }
  return { pending, failed };
}

function toEntityPayload(rec: SyncableEntity): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...rec };
  delete clone.syncStatus; // 同步状态是本地 outbox 元数据，不随行
  return clone;
}

interface UpsertOkResult {
  kind: 'ok';
  results: { client_id: string; status: string }[];
}

async function postEntityBatch(
  type: SyncEntityType,
  items: { client_id: string; updated_at: number; payload: Record<string, unknown> }[],
): Promise<UpsertOkResult | { kind: 'transient' } | { kind: 'body_rejected' }> {
  try {
    const res = await api.post<{ results?: { client_id: string; status: string }[] }>(
      `/api/sync/entities/${type}`,
      { items },
    );
    return { kind: 'ok', results: res.results ?? [] };
  } catch (err) {
    const status = (err as { status?: number }).status;
    const permanent4xx =
      typeof status === 'number' &&
      status >= 400 && status < 500 &&
      status !== 401 && status !== 403 && status !== 429;
    return permanent4xx ? { kind: 'body_rejected' } : { kind: 'transient' };
  }
}

/** 传播本地删除墓碑：每类型合并为一笔请求，瞬态失败保留队列下轮重试 */
async function drainEntityDeleteQueue(userId: string): Promise<void> {
  const queued = getQueuedEntityDeletes(userId);
  if (queued.length === 0) return;

  const byType = new Map<SyncEntityType, QueuedEntityDelete[]>();
  for (const item of queued) {
    const list = byType.get(item.type) ?? [];
    if (list.length < MAX_DELETE_ITEMS_PER_TYPE) list.push(item);
    byType.set(item.type, list);
  }

  const done = new Set<string>();
  for (const [type, items] of byType) {
    if (items.length === 0) continue;
    try {
      await api.post(`/api/sync/entities/${type}/delete`, {
        items: items.map(x => ({ client_id: x.id, updated_at: x.at, payload: {} })),
      });
      // 200 即全部裁决完毕：accepted/stale 都说明服务端已按 LWW 处理，出队
      for (const x of items) done.add(`${type}:${x.id}`);
    } catch {
      // 瞬态失败（429/401/网络）：保留墓碑，下轮重试
    }
  }
  if (done.size > 0) {
    setQueuedEntityDeletes(
      userId,
      getQueuedEntityDeletes(userId).filter(x => !done.has(`${x.type}:${x.id}`)),
    );
  }
}

async function doEntityFlush(
  userId: string,
  batchDelayMs: number,
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  try {
    // 先传播删除墓碑（离线失败留待下轮）
    await drainEntityDeleteQueue(userId);
  } catch {
    // Dexie 本地异常（配额/事务冲突）：墓碑保留队列，下轮重试
  }
  try {
    for (const type of Object.keys(ENTITY_TABLES) as SyncEntityType[]) {
      const table = ENTITY_TABLES[type];
      for (let i = 0; i < MAX_BATCHES_PER_TYPE; i++) {
        const batch = await table
          .where('syncStatus').equals('pending')
          .and(r => r.userId === userId)
          .limit(BATCH_SIZE)
          .toArray();
        if (batch.length === 0) break;

        const items = batch.map(r => ({
          client_id: r.id,
          updated_at: entityVersion(r),
          payload: toEntityPayload(r),
        }));
        const outcome = await postEntityBatch(type, items);

        if (outcome.kind === 'ok') {
          // 服务端逐条裁决：accepted/stale 都已落定（stale 的旧版本由拉取收敛）→ synced；
          // invalid 为该条内容不合法 → failed
          const statusById = new Map(outcome.results.map(r => [r.client_id, r.status]));
          for (const rec of batch) {
            const next: EntitySyncStatus = statusById.get(rec.id) === 'invalid' ? 'failed' : 'synced';
            await table.update(rec.id, { syncStatus: next });
            if (next === 'synced') synced += 1;
            else failed += 1;
          }
        } else if (outcome.kind === 'body_rejected') {
          // 整批 4xx：批量 ≤100 由客户端控制、逐条校验在服务端，
          // 走到这里只可能是线格式缺陷（客户端 bug）——按毒丸终态置 failed，避免无限重试
          for (const rec of batch) {
            await table.update(rec.id, { syncStatus: 'failed' });
            failed += 1;
          }
        } else {
          // 429 限流 / 会话失效 / 网络错误 / 5xx：瞬态，保持 pending，本轮中止；
          // 按连续失败次数指数退避（3s → 6s → ... → 10min 封顶）
          consecutiveTransient += 1;
          backoffUntil = Date.now() + Math.min(3000 * 2 ** (consecutiveTransient - 1), MAX_BACKOFF_MS);
          return { synced, failed };
        }

        const remaining = await table
          .where('syncStatus').equals('pending')
          .and(r => r.userId === userId)
          .limit(1)
          .count();
        if (remaining === 0) break;
        await sleep(batchDelayMs);
      }
    }
    return { synced, failed };
  } catch {
    // Dexie 本地异常（配额/事务冲突）静默中止本轮（对齐 practicePull 静默容错）：
    // 未落库的行保持 pending，下轮幂等重推；调用方均为 void 触发，不能逃逸成 unhandled rejection
    return { synced, failed };
  } finally {
    // 任一批成功或全部冲刷完毕即重置退避
    if (synced > 0 || failed > 0) {
      consecutiveTransient = 0;
      backoffUntil = 0;
    }
  }
}

/**
 * 冲刷三类实体的 pending 记录（outbox）+ 传播本地删除墓碑。
 *
 * 只冲刷当前登录用户名下的实体：未登录期间产生的（userId='main'）在用户确认
 * 合并归属之前不上传。未登录或已有冲刷进行时返回 null。
 */
export async function flushPendingEntities(
  opts?: { batchDelayMs?: number },
): Promise<{ synced: number; failed: number } | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || flushing) return null;
  const userId = String(currentUser.id);
  if (userId === 'main') return null;
  if (Date.now() < backoffUntil) return null;

  const batchDelayMs = opts?.batchDelayMs ?? BATCH_INTERVAL_MS;
  flushing = true;
  try {
    // 跨 tab 锁：多个标签页共享同一 IndexedDB，并发冲刷会重复消耗限流窗口
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return await navigator.locks.request(
        'daytrack-entity-flush',
        { ifAvailable: true },
        async (lock) => (lock ? doEntityFlush(userId, batchDelayMs) : null),
      );
    }
    return await doEntityFlush(userId, batchDelayMs);
  } finally {
    flushing = false;
  }
}

/** 将三类实体的 failed 记录重置为 pending（复用 Profile 手动重试入口） */
export async function resetEntityFailedToPending(): Promise<void> {
  const userId = String(useAuthStore.getState().currentUser?.id ?? 'main');
  for (const table of Object.values(ENTITY_TABLES)) {
    await table
      .where('syncStatus').equals('failed')
      .and(r => r.userId === userId)
      .modify({ syncStatus: 'pending' });
  }
  consecutiveTransient = 0;
  backoffUntil = 0;
}

// ──────────────────── 下行拉取（游标增量 + 墓碑应用） ────────────────────

interface ServerEntityRow {
  id: number;
  client_id: string;
  payload: Record<string, unknown>;
  updated_at: number;
  deleted: boolean;
}

interface PullResponse {
  items: ServerEntityRow[];
  has_more: boolean;
  last_id: number;
}

const cursorKey = (userId: string, type: SyncEntityType) =>
  `daytrack-entity-pull-cursor:${userId}:${type}`;

function isThrottled(): boolean {
  const last = Number(localStorage.getItem(PULL_THROTTLE_KEY) ?? 0);
  return Date.now() - last < PULL_THROTTLE_MS;
}

/** 服务端行 → 本地实体。源设备残留的 userId/syncStatus 必须覆盖 */
function hydrateServerRow(
  type: SyncEntityType,
  row: ServerEntityRow,
  userId: string,
): SyncableEntity {
  const base = {
    ...(row.payload ?? {}),
    id: row.client_id,
    userId,
    syncStatus: 'synced' as const,
  } as SyncableEntity & { updatedAt?: number };
  // 兼容未带 updatedAt 的历史计划载荷：以服务端裁决时间为版本
  if (type === 'weak_plan' && base.updatedAt === undefined) {
    base.updatedAt = row.updated_at;
  }
  return base;
}

/** 单行合并。返回是否写入了新数据（新增或覆盖） */
async function applyServerRow(
  type: SyncEntityType,
  table: Table<SyncableEntity, string>,
  row: ServerEntityRow,
  userId: string,
): Promise<boolean> {
  const local = await table.get(row.client_id);

  if (row.deleted) {
    if (!local) return false; // 本地本就没有，墓碑无需动作
    if (entityVersion(local) >= row.updated_at) {
      // 本地版本更新（墓碑后本端又有编辑）→ 置回 pending 重推，服务端按 LWW 复活
      if (local.syncStatus !== 'pending') {
        await table.update(local.id, { syncStatus: 'pending' });
      }
      return false;
    }
    await table.delete(row.client_id);
    return false;
  }

  if (!local) {
    await table.put(hydrateServerRow(type, row, userId));
    return true;
  }
  const localVersion = entityVersion(local);
  if (row.updated_at > localVersion) {
    await table.put(hydrateServerRow(type, row, userId));
    return true;
  }
  if (localVersion > row.updated_at && local.syncStatus === 'synced') {
    // 本地更新却已标记 synced（时序异常防御）：置回 pending 重推恢复服务端
    await table.update(local.id, { syncStatus: 'pending' });
  }
  return false;
}

/**
 * 拉取当前用户的三类实体（游标增量，含墓碑应用）。
 *
 * - 未登录 / userId='main' / 拉取中 / 1h 内已拉取 → 直接返回 null
 * - force=true 绕过节流（登录成功场景）
 * - 游标按 (用户, 类型) 持久化，每页落盘：中断后跨会话断点续拉
 * - 每类型每轮最多 2 页（与练习记录下行共享 sync_pull 限流预算）；未拉尽不写
 *   节流戳，下轮继续；任一请求失败静默中止，游标不动
 *
 * @returns 实际新增/覆盖的本地实体数；被前置拦截或失败返回 null
 */
export async function pullEntities(opts?: { force?: boolean }): Promise<number | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || pulling) return null;
  const userId = String(currentUser.id);
  if (userId === 'main') return null;
  if (!opts?.force && isThrottled()) return null;

  pulling = true;
  let applied = 0;
  try {
    for (const type of Object.keys(ENTITY_TABLES) as SyncEntityType[]) {
      const table = ENTITY_TABLES[type];
      const key = cursorKey(userId, type);
      let afterId = Number(localStorage.getItem(key) ?? 0) || 0;
      let pages = 0;
      let incomplete = false;
      for (;;) {
        pages += 1;
        let res: PullResponse;
        try {
          res = await api.get<PullResponse>(
            `/api/sync/entities/${type}?after_id=${afterId}&limit=${PULL_PAGE_SIZE}`,
          );
        } catch {
          incomplete = true; // 拉取失败：游标不动，下轮续拉
          break;
        }
        if (res.items?.length) {
          let pageApplied = 0;
          try {
            await db.transaction('rw', table, async () => {
              for (const row of res.items) {
                if (await applyServerRow(type, table, row, userId)) pageApplied += 1;
              }
            });
          } catch {
            // Dexie 本地写入失败（配额/并发升级）：游标不动，下轮续拉（静默容错，
            // 对齐 pullPracticeRecords——调用方 void 触发，异常不得逃逸）
            incomplete = true;
            break;
          }
          applied += pageApplied; // 事务提交成功才计数，中止不虚增
          afterId = res.last_id; // 游标取服务端行号，跳过/墓碑行也推进
          localStorage.setItem(key, String(afterId));
        }
        if (!res.has_more) break;
        if (pages >= MAX_PAGES_PER_TYPE_PER_RUN) {
          incomplete = true; // 页数预算内未拉尽：不写节流戳，下轮继续
          break;
        }
      }
      if (incomplete) return applied;
    }
    localStorage.setItem(PULL_THROTTLE_KEY, String(Date.now()));
    return applied;
  } catch {
    // 兜底：localStorage 等非预期本地异常同样静默，节流戳不写
    return applied;
  } finally {
    pulling = false;
  }
}

/** 仅供测试:重置模块级冲刷/拉取/退避状态(测试间状态隔离) */
export function __resetEntitySyncStateForTests(): void {
  flushing = false;
  pulling = false;
  backoffUntil = 0;
  consecutiveTransient = 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
