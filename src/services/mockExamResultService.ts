/**
 * 真题整卷模考成绩持久化（Dexie `mockExamResults`，v24+）
 * 支持自评未完成的中间态：每评一题即落盘，可从历史页续评
 */
import { db } from '@/lib/db';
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
