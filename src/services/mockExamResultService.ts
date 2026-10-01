/**
 * 真题整卷模考成绩持久化（Dexie `mockExamResults`，v24+）
 * 支持自评未完成的中间态：每评一题即落盘，可从历史页续评
 * 云同步：本地为权威（续评即时写本地），push 全量 upsert + pull 仅补本地缺失（换设备恢复）
 */
import { db } from '@/lib/db';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { MockExamResult } from '@/types';

export async function saveExamResult(result: MockExamResult): Promise<void> {
  await db.mockExamResults.put(result);
}

/** 历史成绩（按完成时间倒序） */
export async function getExamHistory(userId: string): Promise<MockExamResult[]> {
  const rows = await db.mockExamResults
    .where('userId').equals(userId)
    .toArray();
  return rows.sort((a, b) => b.finishedAt - a.finishedAt);
}

/** 最近一条自评未完成的整卷成绩（用于续评入口） */
export async function getLatestUnfinished(userId: string): Promise<MockExamResult | undefined> {
  const history = await getExamHistory(userId);
  return history.find(r => !r.selfGradingComplete);
}

export async function deleteExamResult(id: string, userId: string): Promise<void> {
  await db.mockExamResults.delete(id);
  // tombstone：云同步是 upsert-only + pull 补缺失，删除只发生在本地；
  // 不记录已删 id 的话，下次同步 pull 会把服务端残留行拉回本地（删除被复活）
  const ids = getDeletedIds(userId);
  if (!ids.includes(id)) setDeletedIds(userId, [...ids, id]);
}

// ==================== 删除 tombstone（按用户隔离） ====================

const TOMBSTONE_PREFIX = 'mockExamDeletedIds:';
// 上限防无界增长（17 套真题/年，实际数量远小于上限）
const TOMBSTONE_MAX = 200;

function getDeletedIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(TOMBSTONE_PREFIX + userId);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function setDeletedIds(userId: string, ids: string[]): void {
  localStorage.setItem(TOMBSTONE_PREFIX + userId, JSON.stringify(ids.slice(-TOMBSTONE_MAX)));
}

/** 同步前清理服务端已删记录的残留副本；删除失败的 id 保留 tombstone 供下次重试 */
async function purgeServerDeleted(userId: string): Promise<void> {
  const ids = getDeletedIds(userId);
  if (ids.length === 0) return;
  const remaining: string[] = [];
  for (const id of ids) {
    try {
      await api.delete(`/api/mock-exam/results/${encodeURIComponent(id)}`);
      // 成功（含服务端本就不存在 deleted=0）：无需再跳过该 id
    } catch {
      remaining.push(id); // 离线/网络失败：保留，pull 阶段继续跳过防止复活
    }
  }
  setDeletedIds(userId, remaining);
}

// ==================== 云同步 ====================

const CLOUD_BATCH = 100;

/** 服务端下发的 payload 结构校验（坏数据/旧版本不污染本地库） */
function isMockExamResultPayload(v: unknown): v is MockExamResult {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === 'string'
    && typeof r.userId === 'string'
    && typeof r.year === 'number'
    && Array.isArray(r.details);
}

/** 本地全量推云端（批量 upsert，幂等；服务端按 (user_id, result_id) 去重） */
export async function pushResultsToCloud(results: MockExamResult[]): Promise<void> {
  if (results.length === 0) return;
  for (let i = 0; i < results.length; i += CLOUD_BATCH) {
    const batch = results.slice(i, i + CLOUD_BATCH);
    await api.post('/api/mock-exam/results', {
      results: batch.map(r => ({ id: r.id, year: r.year, payload: r })),
    });
  }
}

/** 拉取服务端全部整卷成绩（已过滤非法 payload） */
export async function pullResultsFromCloud(): Promise<MockExamResult[]> {
  const data = await api.get<{ id: string; year: number; payload: unknown }[]>('/api/mock-exam/results');
  return data.map(d => d.payload).filter(isMockExamResultPayload);
}

/**
 * 一键云同步：push 本地全量 → pull 远端仅补本地缺失。
 * 已存在同 id 的记录保留本地（本地是续评权威；远端旧副本已被刚才的 push 覆盖）
 * @returns 新增（恢复）的记录数
 */
export async function syncMockExamResultsWithCloud(userId: string): Promise<number> {
  // 0. 清理服务端已删记录的残留副本（失败则 tombstone 继续在 pull 阶段防复活）
  await purgeServerDeleted(userId);

  const local = await getExamHistory(userId);
  await pushResultsToCloud(local);

  const remote = await pullResultsFromCloud();
  const deleted = new Set(getDeletedIds(userId));
  let added = 0;
  for (const r of remote) {
    if (deleted.has(r.id)) continue; // 服务端删除刚失败（离线）：跳过防止复活
    const existing = await db.mockExamResults.get(r.id);
    if (!existing) {
      await db.mockExamResults.put(r);
      added++;
    }
  }
  return added;
}

// ==================== 登录/启动后台同步（换设备恢复历史与续评进度） ====================

const AUTO_SYNC_THROTTLE_KEY = 'daytrack-mock-exam-sync-at';
const AUTO_SYNC_THROTTLE_MS = 24 * 60 * 60 * 1000;
let autoSyncing = false;

/**
 * 登录成功 / 启动时的后台云同步：push 本地全量 → pull 远端补缺失，24h 节流
 * 防止每次启动都全量推送；force=true（登录成功场景）绕过节流。
 * 静默容错：失败不写节流戳，下一轮重试；未登录 / 'main' 未合并态不执行。
 * @returns 恢复（新增）的记录数；被前置拦截或失败返回 null
 */
export async function syncMockExamResultsInBackground(
  opts?: { force?: boolean },
): Promise<number | null> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || autoSyncing) return null;
  const userId = String(currentUser.id);
  if (userId === 'main') return null;
  if (!opts?.force) {
    const last = Number(localStorage.getItem(AUTO_SYNC_THROTTLE_KEY) ?? 0);
    if (Date.now() - last < AUTO_SYNC_THROTTLE_MS) return null;
  }
  autoSyncing = true;
  try {
    const added = await syncMockExamResultsWithCloud(userId);
    localStorage.setItem(AUTO_SYNC_THROTTLE_KEY, String(Date.now()));
    return added;
  } catch {
    return null; // 静默：离线/服务端错误不阻塞启动；节流戳不写，下轮重试
  } finally {
    autoSyncing = false;
  }
}

/** 测试专用：重置模块级并发守卫（跨用例隔离） */
export function __resetMockExamSyncForTests(): void {
  autoSyncing = false;
}
