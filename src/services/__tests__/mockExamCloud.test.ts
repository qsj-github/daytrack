import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import type { MockExamResult } from '@/types';
import {
  pushResultsToCloud, pullResultsFromCloud, syncMockExamResultsWithCloud,
  deleteExamResult,
} from '../mockExamResultService';

// vi.hoisted 保证 mock 工厂引用已初始化的 vi.fn（hoisting 死区规避）
const { mockApi } = vi.hoisted(() => ({
  mockApi: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

vi.mock('@/services/api', () => ({ api: mockApi }));

function makeResult(overrides: Partial<MockExamResult> = {}): MockExamResult {
  return {
    id: 'r1',
    userId: 'u1',
    year: 2022,
    examId: 'exam-408-2022',
    objectiveScore: 80,
    subjectiveScore: 35,
    totalScore: 115,
    fullScore: 150,
    duration: 60000,
    startedAt: 0,
    finishedAt: 1000,
    selfGradingComplete: true,
    details: [],
    ...overrides,
  };
}

describe('mockExamResultService 云同步', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.mockExamResults.clear();
  });

  describe('pushResultsToCloud', () => {
    it('空列表不发起请求', async () => {
      await pushResultsToCloud([]);
      expect(mockApi.post).not.toHaveBeenCalled();
    });

    it('>100 条按 100 条分批上传', async () => {
      const results = Array.from({ length: 250 }, (_, i) => makeResult({ id: `r${i}` }));
      await pushResultsToCloud(results);
      expect(mockApi.post).toHaveBeenCalledTimes(3);
      const sizes = mockApi.post.mock.calls.map((c) => (c[1] as { results: unknown[] }).results.length);
      expect(sizes).toEqual([100, 100, 50]);
    });

    it('payload 携带 id/year/全量数据', async () => {
      await pushResultsToCloud([makeResult({ id: 'rid-1', totalScore: 99 })]);
      const body = mockApi.post.mock.calls[0]![1] as { results: { id: string; year: number; payload: MockExamResult }[] };
      expect(body).toEqual({
        results: [{ id: 'rid-1', year: 2022, payload: expect.objectContaining({ totalScore: 99, details: [] }) }],
      });
    });
  });

  describe('pullResultsFromCloud', () => {
    it('过滤掉非法 payload，只返回结构完整记录', async () => {
      mockApi.get.mockResolvedValue([
        { id: 'a', year: 2022, payload: makeResult({ id: 'a' }) },
        { id: 'bad', year: 2022, payload: { id: 'bad' } },        // 缺 userId/details
        { id: null, year: 2022, payload: { broken: true } },       // 缺 id
      ]);
      const results = await pullResultsFromCloud();
      expect(results.map(r => r.id)).toEqual(['a']);
    });
  });

  describe('syncMockExamResultsWithCloud', () => {
    it('push 本地后 pull，仅补本地缺失记录并返回新增数', async () => {
      // 本地已有 r-local；云端含 r-local（旧副本）与 r-remote（换设备遗留）
      await db.mockExamResults.put(makeResult({ id: 'r-local', totalScore: 125 }));
      mockApi.post.mockResolvedValue({ ok: true });
      mockApi.get.mockResolvedValue([
        { id: 'r-local', year: 2022, payload: makeResult({ id: 'r-local', totalScore: 100 }) },
        { id: 'r-remote', year: 2021, payload: makeResult({ id: 'r-remote', year: 2021 }) },
      ]);

      const added = await syncMockExamResultsWithCloud('u1');
      expect(added).toBe(1);

      // 本地保留续评权威（r-local 不被远端旧值覆盖）
      const local = await db.mockExamResults.get('r-local');
      expect(local?.totalScore).toBe(125);
      expect(await db.mockExamResults.get('r-remote')).toBeDefined();

      // push 携带的是本地全量
      expect(mockApi.post).toHaveBeenCalledWith(
        '/api/mock-exam/results',
        expect.objectContaining({ results: [{ id: 'r-local', year: 2022, payload: expect.objectContaining({ totalScore: 125 }) }] }),
      );
    });

    it('云端为空时只上传本地，不新增', async () => {
      await db.mockExamResults.put(makeResult({ id: 'only-local' }));
      mockApi.post.mockResolvedValue({ ok: true });
      mockApi.get.mockResolvedValue([]);

      const added = await syncMockExamResultsWithCloud('u1');
      expect(added).toBe(0);
      expect(mockApi.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('删除防复活（tombstone）', () => {
    it('已删除的记录不被 pull 复活；服务端删除成功后清除 tombstone', async () => {
      await db.mockExamResults.put(makeResult({ id: 'r-del' }));
      await deleteExamResult('r-del', 'u1');

      // 有状态服务器模型：DELETE 真正移除行，GET 返回剩余
      const serverRows = [{ id: 'r-del', year: 2022, payload: makeResult({ id: 'r-del' }) }];
      mockApi.delete.mockImplementation((path: string) => {
        const id = path.split('/').pop()!;
        const before = serverRows.length;
        for (let i = serverRows.length - 1; i >= 0; i--) {
          if (serverRows[i]!.id === id) serverRows.splice(i, 1);
        }
        return Promise.resolve({ ok: true, deleted: before - serverRows.length ? 1 : 0 });
      });
      mockApi.post.mockResolvedValue({ ok: true });
      mockApi.get.mockImplementation(() => Promise.resolve([...serverRows]));

      const added = await syncMockExamResultsWithCloud('u1');
      expect(added).toBe(0);
      expect(await db.mockExamResults.get('r-del')).toBeUndefined();
      expect(mockApi.delete).toHaveBeenCalledWith('/api/mock-exam/results/r-del');
      // 服务端已删，tombstone 清空
      expect(JSON.parse(localStorage.getItem('mockExamDeletedIds:u1')!)).toEqual([]);
    });

    it('离线删除：服务端删除失败时本地仍不复活，tombstone 保留待重试', async () => {
      await deleteExamResult('r-off', 'u1');

      mockApi.delete.mockRejectedValue(new Error('offline'));
      mockApi.post.mockResolvedValue({ ok: true });
      mockApi.get.mockResolvedValue([
        { id: 'r-off', year: 2022, payload: makeResult({ id: 'r-off' }) },
      ]);

      const added = await syncMockExamResultsWithCloud('u1');
      expect(added).toBe(0);
      expect(await db.mockExamResults.get('r-off')).toBeUndefined();
      expect(JSON.parse(localStorage.getItem('mockExamDeletedIds:u1')!)).toContain('r-off');
    });
  });
});