import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * 练习记录删除墓碑（本地删除 → 服务端副本清除）。
 *
 * 下行拉取是"补缺失"语义：只补本地没有的行。若服务端副本不删，
 * 换设备/清库后会把本地已删除的记录重新拉回（删除被复活）。
 * 删除只发生在本地（Dexie 事务），墓碑记在 localStorage，
 * 由 purgeDeletedRecordsFromCloud 重试 DELETE 端点，成功后清除墓碑——
 * 与 mock-exam 成绩删除（tombstone + DELETE 端点）同一套语义。
 */

const TOMBSTONE_PREFIX = 'daytrack-deleted-records:';
const TOMBSTONE_MAX = 200;   // 上限防无界增长（删除是低频操作）
const PURGE_MAX_PER_RUN = 5; // 与上行 sync_user 限流（10 次/60s）共用窗口，单轮限量

function tombstoneKey(userId: string): string {
  return TOMBSTONE_PREFIX + userId;
}

export function getDeletedRecordIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(tombstoneKey(userId));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function setDeletedRecordIds(userId: string, ids: string[]): void {
  localStorage.setItem(tombstoneKey(userId), JSON.stringify(ids.slice(-TOMBSTONE_MAX)));
}

/** 记录一条已删除记录（幂等；超过上限时丢弃最旧的墓碑） */
export function recordDeletedRecord(userId: string, recordId: string): void {
  const ids = getDeletedRecordIds(userId);
  if (!ids.includes(recordId)) setDeletedRecordIds(userId, [...ids, recordId]);
}

/** 撤销删除时清除墓碑（配合记录置回 pending 重推，见 useWrongNoteStore.undoDelete） */
export function clearDeletedRecord(userId: string, recordId: string): void {
  setDeletedRecordIds(userId, getDeletedRecordIds(userId).filter(id => id !== recordId));
}

/** 测试专用：清空指定用户墓碑 */
export function __clearDeletedRecordsForTests(userId: string): void {
  localStorage.removeItem(tombstoneKey(userId));
}

/**
 * 重试清除服务端已删记录的副本；成功（含服务端本就不存在 deleted=0）即移除墓碑，
 * 失败（离线/401/429）保留供下次重试。未登录或账号不匹配时不发请求，
 * 避免把墓碑错误地应用到他人账号。
 * @returns 本轮成功清除的条数
 */
export async function purgeDeletedRecordsFromCloud(
  userId: string,
  maxPerRun: number = PURGE_MAX_PER_RUN,
): Promise<number> {
  const { isAuthenticated, currentUser } = useAuthStore.getState();
  if (!isAuthenticated || !currentUser || String(currentUser.id) !== userId) return 0;
  const ids = getDeletedRecordIds(userId);
  if (ids.length === 0) return 0;

  let purged = 0;
  const remaining: string[] = [];
  for (const id of ids) {
    if (purged >= maxPerRun) {
      remaining.push(id); // 超出单轮预算：留到下轮（限流窗口有限）
      continue;
    }
    try {
      await api.delete(`/api/sync/practice/${encodeURIComponent(id)}`);
      purged += 1;
    } catch {
      remaining.push(id); // 瞬态失败：保留墓碑，下轮重试
    }
  }
  setDeletedRecordIds(userId, remaining);
  return purged;
}