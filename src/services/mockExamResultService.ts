/**
 * 真题整卷模考成绩持久化（Dexie `mockExamResults`，v24+）
 * 支持自评未完成的中间态：每评一题即落盘，可从历史页续评
 * 云同步：本地为权威（续评即时写本地），push 全量 upsert + pull 仅补本地缺失（换设备恢复）
 */
import { db } from '@/lib/db';
import { api } from '@/services/api';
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

export async function deleteExamResult(id: string): Promise<void> {
  await db.mockExamResults.delete(id);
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
  const local = await getExamHistory(userId);
  await pushResultsToCloud(local);

  const remote = await pullResultsFromCloud();
  let added = 0;
  for (const r of remote) {
    const existing = await db.mockExamResults.get(r.id);
    if (!existing) {
      await db.mockExamResults.put(r);
      added++;
    }
  }
  return added;
}
