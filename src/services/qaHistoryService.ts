import { db } from '../lib/db';
import type { QARecord } from '../types';
import type { RAGSource } from './rag/streamService';

export type { QARecord, RAGSource };

export const qaHistoryService: {
  add(record: QARecord): Promise<void>;
  getAll(subject?: string): Promise<QARecord[]>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
  clearBySubject(subject?: string): Promise<void>;
} = {
  async add(record: QARecord): Promise<void> {
    await db.qaHistory.put(record);
  },

  async getAll(subject?: string): Promise<QARecord[]> {
    let records: QARecord[];
    if (subject) {
      records = await db.qaHistory.where('subject').equals(subject).toArray();
    } else {
      records = await db.qaHistory.toArray();
    }
    // 按 createdAt 降序排列（最新的在前）
    return records.sort((a, b) => b.createdAt - a.createdAt);
  },

  async delete(id: string): Promise<void> {
    await db.qaHistory.delete(id);
  },

  async clear(): Promise<void> {
    await db.qaHistory.clear();
  },

  async clearBySubject(subject?: string): Promise<void> {
    if (!subject) {
      await db.qaHistory.clear();
      return;
    }
    const ids = await db.qaHistory.where('subject').equals(subject).primaryKeys();
    await db.qaHistory.bulkDelete(ids);
  },
};
