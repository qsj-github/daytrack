import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import type { MockExamResult } from '@/types';
import {
  saveExamResult, getExamHistory, getLatestUnfinished, deleteExamResult,
} from '../mockExamResultService';

function makeResult(overrides: Partial<MockExamResult>): MockExamResult {
  return {
    id: 'r1',
    userId: 'u1',
    year: 2022,
    examId: 'exam-408-2022',
    objectiveScore: 80,
    subjectiveScore: 0,
    totalScore: 80,
    fullScore: 150,
    duration: 60000,
    startedAt: 0,
    finishedAt: 1000,
    selfGradingComplete: true,
    details: [],
    ...overrides,
  };
}

describe('mockExamResultService', () => {
  beforeEach(async () => {
    await db.mockExamResults.clear();
  });

  describe('getExamHistory', () => {
    it('按完成时间倒序返回', async () => {
      await saveExamResult(makeResult({ id: 'old', finishedAt: 100 }));
      await saveExamResult(makeResult({ id: 'new', finishedAt: 300 }));
      await saveExamResult(makeResult({ id: 'mid', finishedAt: 200 }));

      const history = await getExamHistory('u1');
      expect(history.map(r => r.id)).toEqual(['new', 'mid', 'old']);
    });

    it('按 userId 隔离，不返回其他用户成绩', async () => {
      await saveExamResult(makeResult({ id: 'mine', userId: 'u1' }));
      await saveExamResult(makeResult({ id: 'others', userId: 'u2' }));

      const history = await getExamHistory('u1');
      expect(history.map(r => r.id)).toEqual(['mine']);
      expect(await getExamHistory('u2')).toHaveLength(1);
    });

    it('无记录时返回空数组', async () => {
      expect(await getExamHistory('nobody')).toEqual([]);
    });
  });

  describe('getLatestUnfinished', () => {
    it('返回最近一条自评未完成的整卷（用于续评入口）', async () => {
      await saveExamResult(makeResult({ id: 'done-old', finishedAt: 100, selfGradingComplete: true }));
      await saveExamResult(makeResult({ id: 'unfinished-old', finishedAt: 200, selfGradingComplete: false }));
      await saveExamResult(makeResult({ id: 'unfinished-new', finishedAt: 300, selfGradingComplete: false }));

      const latest = await getLatestUnfinished('u1');
      expect(latest?.id).toBe('unfinished-new');
    });

    it('存在未完成但更早、最近一条已完成时，仍返回未完成的那条', async () => {
      await saveExamResult(makeResult({ id: 'unfinished-old', finishedAt: 100, selfGradingComplete: false }));
      await saveExamResult(makeResult({ id: 'done-new', finishedAt: 300, selfGradingComplete: true }));

      const latest = await getLatestUnfinished('u1');
      expect(latest?.id).toBe('unfinished-old');
    });

    it('全部已完成时返回 undefined', async () => {
      await saveExamResult(makeResult({ id: 'done', selfGradingComplete: true }));
      expect(await getLatestUnfinished('u1')).toBeUndefined();
    });
  });

  describe('saveExamResult / deleteExamResult', () => {
    it('put 幂等：续评回写同 id 不产生重复行', async () => {
      const first = makeResult({ id: 'r1', selfGradingComplete: false, subjectiveScore: 0 });
      await saveExamResult(first);

      // 模拟自评进度回写：评完一题后覆盖同一条记录
      const updated = { ...first, selfGradingComplete: true, subjectiveScore: 35, totalScore: 115 };
      await saveExamResult(updated);

      const history = await getExamHistory('u1');
      expect(history).toHaveLength(1);
      expect(history[0]!.totalScore).toBe(115);
      expect(history[0]!.selfGradingComplete).toBe(true);
    });

    it('deleteExamResult 删除后历史不再包含，且写入 tombstone（防 pull 复活）', async () => {
      await saveExamResult(makeResult({ id: 'r1' }));
      await deleteExamResult('r1', 'u1');
      expect(await getExamHistory('u1')).toEqual([]);
      expect(JSON.parse(localStorage.getItem('mockExamDeletedIds:u1')!)).toContain('r1');
    });

    it('tombstone 按用户隔离', async () => {
      await deleteExamResult('r1', 'u1');
      expect(JSON.parse(localStorage.getItem('mockExamDeletedIds:u2')! ?? '[]')).toEqual([]);
    });
  });
});
