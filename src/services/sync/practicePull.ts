import { api } from '@/services/api';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import { getDeletedRecordIds, purgeDeletedRecordsFromCloud } from './practiceDelete';
import type { ErrorGeneCategory, ErrorGeneTag, PracticeRecord } from '@/types';

/**
 * 下行拉取链路：登录/启动时从服务端拉取当前用户的历史练习记录并合并进本地。
 *
 * 服务端 GET /api/sync/practice 以自增 id 为游标增量翻页（纯追加表）；
 * 本地记录 id 即服务端 client_id，按主键判重——本地权威，已存在即跳过。
 * 拉取记录固定置 syncStatus='synced'，避免被上行 outbox 重复冲刷（回环）。
 * 与上行 flushPendingSync 无记录交集（上行只碰 pending/failed），可安全并行。
 */

const PULL_PAGE_SIZE = 200;
const THROTTLE_KEY = 'daytrack-pull-last-at';
const THROTTLE_MS = 24 * 60 * 60 * 1000;
// 与服务端 _pull_limiter(scope="sync_pull") 对齐：10 次/60s 按用户。
// 拉取循环必须自带速率预算，否则 >10 页（旧实现 >1000 条）必撞 429 静默中止。
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_IN_WINDOW = 10;
const RATE_MARGIN_MS = 50;

// 模块级重入守卫（跨 tab 并发拉取幂等无害，无需 Web Locks）
let pulling = false;
// 本会话已发出的拉取请求时间戳（滑动窗口速率预算）
let requestTimes: number[] = [];

const cursorKey = (userId: string) => `daytrack-pull-cursor:${userId}`;

/**
 * 为满足服务端 10 次/60s 限流，下一请求前需等待的毫秒数（0=立即放行）。
 * 纯函数，便于测试；requestTimes 按时间升序。
 */
export function pullThrottleWaitMs(times: number[], now: number): number {
  const recent = times.filter(t => now - t < RATE_WINDOW_MS);
  if (recent.length < RATE_MAX_IN_WINDOW) return 0;
  // 等到窗口内最早一次请求滑出，再补 50ms 余量
  const earliest = recent[0];
  if (earliest === undefined) return 0; // length≥10 时不会走到，仅为类型收窄
  return RATE_WINDOW_MS - (now - earliest) + RATE_MARGIN_MS;
}

/** 取得一次请求配额：预算不足时等待至窗口滑动，然后记录本次请求时间。 */
async function takeRateSlot(): Promise<void> {
  for (;;) {
    const wait = pullThrottleWaitMs(requestTimes, Date.now());
    if (wait <= 0) break;
    await new Promise(r => setTimeout(r, wait));
  }
  const cutoff = Date.now() - RATE_WINDOW_MS;
  requestTimes = requestTimes.filter(t => t >= cutoff); // 修剪窗口外，防数组增长
  requestTimes.push(Date.now());
}

/** 测试专用：重置模块级并发守卫与速率预算（跨用例隔离）。 */
export function __resetPullStateForTests(): void {
  pulling = false;
  requestTimes = [];
}

interface ServerPullRow {
  id: number;
  client_id: string | null;
  question_id: string;
  subject: string | null;
  is_correct: boolean;
  answered_at: number | null;
  data: Record<string, unknown> | null;
}

interface PullResponse {
  records: ServerPullRow[];
  has_more: boolean;
  last_id: number;
}

/** 服务端行 → 本地 PracticeRecord。data 内 userId/syncStatus 是源设备残留，必须覆盖；
 *  errorGenes 是随行传输的错因标签，由 extractErrorGenes 单独落 errorGenes 表，不进记录。 */
export function mapServerRow(row: ServerPullRow, userId: string): PracticeRecord {
  const data = { ...((row.data ?? {}) as Record<string, unknown> & { errorGenes?: unknown }) };
  delete data.errorGenes; // 随行标签单独落 errorGenes 表，不残留在记录字段
  return {
    ...(data as Partial<PracticeRecord>),
    id: row.client_id ?? `pulled-${row.id}`,
    userId,
    questionId: row.question_id,
    subject: row.subject || 'unknown', // 脏数据兜底，与上行 toSyncPayload 对称
    isCorrect: row.is_correct,
    answeredAt: row.answered_at ?? Date.now(),
    syncStatus: 'synced',
  } as PracticeRecord;
}

/** 合法错因基因类别（与 ErrorGeneCategory / errorGeneService 保持一致） */
const VALID_GENE_CATEGORIES: ReadonlySet<string> = new Set([
  'concept-forgotten', 'concept-misunderstood', 'application-failure', 'confusion',
  'misreading', 'careless', 'calculation', 'method', 'time-pressure', 'logic-gap',
  'knowledge-gap', 'unknown',
]);

/**
 * 服务端 data.errorGenes → 本地 ErrorGeneTag[]（跨端传输的 LLM 产物，逐字段校验）。
 * 非法条目丢弃；id 缺失时回退到确定性 `${recordId}-gene-${i}`（与 createErrorGeneTags 同构），
 * 保证重复拉取幂等不重插。
 */
export function extractErrorGenes(row: ServerPullRow, recordId: string): ErrorGeneTag[] {
  const raw = (row.data ?? {}).errorGenes;
  if (!Array.isArray(raw)) return [];
  const genes: ErrorGeneTag[] = [];
  for (let i = 0; i < raw.length && genes.length < 20; i++) {
    const g = raw[i] as Record<string, unknown> | null;
    if (!g || typeof g !== 'object') continue;
    if (typeof g.category !== 'string' || !VALID_GENE_CATEGORIES.has(g.category)) continue;
    if (typeof g.knowledgePoint !== 'string' || !g.knowledgePoint.trim()) continue;
    genes.push({
      id: typeof g.id === 'string' && g.id ? g.id : `${recordId}-gene-${i}`,
      recordId,
      category: g.category as ErrorGeneCategory,
      knowledgePoint: g.knowledgePoint,
      reason: typeof g.reason === 'string' ? g.reason : '',
      confidence: typeof g.confidence === 'number' && Number.isFinite(g.confidence)
        ? Math.min(1, Math.max(0, g.confidence))
        : 0,
      suggestion: typeof g.suggestion === 'string' ? g.suggestion : '',
      createdAt: typeof g.createdAt === 'number' ? g.createdAt : Date.now(),
    });
  }
  return genes;
}

function isThrottled(): boolean {
  const last = Number(localStorage.getItem(THROTTLE_KEY) ?? 0);
  return Date.now() - last < THROTTLE_MS;
}

/** 上次成功拉取时间（Profile 数据新鲜度展示用）；从未拉取返回 null */
export function getLastPullAt(): number | null {
  const last = Number(localStorage.getItem(THROTTLE_KEY) ?? 0);
  return last > 0 ? last : null;
}

/**
 * 拉取当前用户的全部历史练习记录（游标翻页至尽头）。
 *
 * - 未登录 / userId='main' / 拉取中 / 24h 内已拉取 → 直接返回 0
 * - force=true 绕过节流（登录成功场景）
 * - 游标（服务端行 id）按用户持久化，每页落盘：中断/失败后可跨会话断点续拉，
 *   完成后再次拉取为增量（只取 cursor 之后的新行），不再全量重扫
 * - 任一页失败即中止：已提交页保留，节流戳不写，下轮从游标续拉
 * - 静默容错，任何异常不向上抛
 *
 * 注意：游标依赖服务端自增 id 单调递增；若服务端 DB 被整库重建（行 id 复位），
 * 需同步清理客户端 daytrack-pull-cursor:* 键，否则会跳过新行。
 *
 * @returns 实际新写入本地条数；被前置拦截或失败返回 null
 */
export async function pullPracticeRecords(opts?: { force?: boolean }): Promise<number | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || pulling) return null;
  const userId = String(currentUser.id);
  if (userId === 'main') return null; // 未登录期记录不参与云端互通
  if (!opts?.force && isThrottled()) return null;

  pulling = true;
  const key = cursorKey(userId);
  let afterId = Number(localStorage.getItem(key) ?? 0) || 0;
  let inserted = 0;
  try {
    // 先重试清除服务端已删记录副本（墓碑队列），否则补缺失会复活本地已删记录
    await purgeDeletedRecordsFromCloud(userId);
    const deletedIds = new Set(getDeletedRecordIds(userId));
    for (;;) {
      await takeRateSlot(); // 10 次/60s 预算内放行，超出则等待窗口滑动
      const res = await api.get<PullResponse>(
        `/api/sync/practice?after_id=${afterId}&limit=${PULL_PAGE_SIZE}`
      );
      if (res.records.length) {
        await db.transaction('rw', db.practiceRecords, db.errorGenes, async () => {
          for (const row of res.records) {
            if (!row.client_id) continue; // 无幂等键的历史行（理论不存在），防御跳过
            if (deletedIds.has(row.client_id)) continue; // 删除墓碑（服务端清除尚未成功），不复活
            const local = await db.practiceRecords.get(row.client_id);
            if (local) {
              // SM-2 复习状态跨端收敛：仅当服务端 lastReviewedAt 更新（远端闪卡评分/复习）
              // 时合并复习字段，其余字段维持本地权威；服务端已有该状态，不置 pending。
              // 本地较新（离线评分）则不动，下轮上行按同一 LWW 键胜回，双向收敛
              const serverLra = typeof row.data?.lastReviewedAt === 'number' ? row.data.lastReviewedAt : 0;
              const localLra = typeof local.lastReviewedAt === 'number' ? local.lastReviewedAt : 0;
              if (serverLra > localLra) {
                const d = row.data ?? {}; // serverLra>0 蕴含 data 非空，兜底空对象
                await db.practiceRecords.update(local.id, {
                  sm2EfFactor: d.sm2EfFactor as number | undefined,
                  sm2Interval: d.sm2Interval as number | undefined,
                  sm2Repetitions: d.sm2Repetitions as number | undefined,
                  sm2LastQuality: d.sm2LastQuality as number | undefined,
                  nextReviewAt: d.nextReviewAt as number | undefined,
                  lastReviewedAt: serverLra,
                  reviewedCount: typeof d.reviewedCount === 'number' ? d.reviewedCount : local.reviewedCount,
                  reviewHistory: Array.isArray(d.reviewHistory) ? d.reviewHistory : local.reviewHistory,
                });
              }
              continue; // 本地权威，不覆盖
            }
            await db.practiceRecords.put(mapServerRow(row, userId));
            inserted += 1;
            // 错因标签随行落库（已存在同 id 不重插；本地诊断产物优先）
            for (const gene of extractErrorGenes(row, row.client_id)) {
              if (!(await db.errorGenes.get(gene.id))) await db.errorGenes.add(gene);
            }
          }
        });
        afterId = res.last_id; // 游标取服务端行号，跳过的重复行也推进
        localStorage.setItem(key, String(afterId)); // 每页落盘，中断可续拉
      }
      if (!res.has_more) break;
    }
    localStorage.setItem(THROTTLE_KEY, String(Date.now()));
    return inserted;
  } catch {
    // 静默：下行失败不影响使用；节流戳不写，下次启动/登录从游标续拉
    return null;
  } finally {
    pulling = false;
  }
}
