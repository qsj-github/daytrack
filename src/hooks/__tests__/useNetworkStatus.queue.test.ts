/**
 * AI 离线队列消费兜底测试 — errorGeneDiagnosis 的记录归属校验。
 *
 * 队列级过滤（processQueue 按 userId 戳过滤）覆盖修复后的新条目；
 * 本文件覆盖修复前入库的无戳遗留条目：消费时若记录归属与当前会话不符，
 * 必须拒绝代跑（否则会跨账号回写错因并以当前账号生成污染的补弱计划）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordGet: vi.fn(),
  processWrongAnswer: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: { practiceRecords: { get: mocks.recordGet } },
}));
vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: { getState: () => ({ processWrongAnswer: mocks.processWrongAnswer }) },
}));
vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ currentUser: { id: 'userB' } }) },
}));

import { defaultQueueHandler } from '../useNetworkStatus';
import type { PracticeRecord } from '@/types';

function makeRecord(id: string, userId: string): PracticeRecord {
  return {
    id,
    questionId: 'q-1',
    userId,
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: '数据结构',
    chapter: '1.1',
    answeredAt: 1000,
    reviewedCount: 0,
    lastReviewedAt: 1000,
    syncStatus: 'pending',
  } as PracticeRecord;
}

describe('defaultQueueHandler — errorGeneDiagnosis 记录归属兜底', () => {
  beforeEach(() => {
    mocks.recordGet.mockReset();
    mocks.processWrongAnswer.mockReset().mockResolvedValue(true);
  });

  it('记录属于当前用户：正常重跑诊断', async () => {
    const record = makeRecord('rec-b', 'userB');
    mocks.recordGet.mockResolvedValue(record);

    const result = await defaultQueueHandler('errorGeneDiagnosis', { recordId: 'rec-b' });

    expect(mocks.processWrongAnswer).toHaveBeenCalledTimes(1);
    expect(mocks.processWrongAnswer).toHaveBeenCalledWith(record);
    expect(result).toBe(true);
  });

  it('记录属于他人账号：拒绝代跑并标记完成（不烧重试次数）', async () => {
    const record = makeRecord('rec-a', 'userA');
    mocks.recordGet.mockResolvedValue(record);

    const result = await defaultQueueHandler('errorGeneDiagnosis', { recordId: 'rec-a' });

    expect(result).toBeNull();
    expect(mocks.processWrongAnswer).not.toHaveBeenCalled();
  });

  it('记录已删除：视为完成', async () => {
    mocks.recordGet.mockResolvedValue(undefined);

    const result = await defaultQueueHandler('errorGeneDiagnosis', { recordId: 'gone' });

    expect(result).toBeNull();
    expect(mocks.processWrongAnswer).not.toHaveBeenCalled();
  });
});
