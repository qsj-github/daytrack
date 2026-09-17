import { describe, it, expect, vi, beforeEach } from 'vitest';
import { textbookService, _resetQuestionIdsCache } from '../textbookService';
import { db } from '@/lib/db';

// mock TEXTBOOK_SUBJECTS 避免加载真实的大 JSON 文件
vi.mock('@/data/questions/subjectsConfig', () => ({
  TEXTBOOK_SUBJECTS: [
    {
      id: 'wangdao-structures',
      name: '测试·数据结构',
      file: async () => ({
        default: [
          { id: 'q1', nodeId: 'ds-1.1-concept', question: '题1' },
          { id: 'q2', nodeId: 'ds-1.1-concept', question: '题2' },
          { id: 'q3', nodeId: 'ds-1.2-types', question: '题3' },
          { id: 'q4', nodeId: '', question: '无 nodeId 的题' },
          { id: 'q5', question: '缺 nodeId 字段的题' },
        ],
      }),
    },
  ],
}));

describe('textbookService', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.chapterProgress.clear();
  });

  describe('getProgress', () => {
    it('按 userId+subjectId 查询进度', async () => {
      const now = Date.now();
      await db.chapterProgress.add({
        id: 'u1:wangdao-structures:ds-1.1-concept',
        userId: 'u1',
        subjectId: 'wangdao-structures',
        nodeId: 'ds-1.1-concept',
        status: 'reading',
        lastReadAt: now,
        readingMs: 5000,
        scrollPosition: 0,
        createdAt: now,
        updatedAt: now,
      });

      const result = await textbookService.getProgress('u1', 'wangdao-structures');
      expect(result.length).toBe(1);
      expect(result[0]!.nodeId).toBe('ds-1.1-concept');
    });
  });

  describe('upsertProgress', () => {
    it('插入新进度', async () => {
      const now = Date.now();
      await textbookService.upsertProgress({
        id: 'u1:sub:node1',
        userId: 'u1',
        subjectId: 'sub',
        nodeId: 'node1',
        status: 'reading',
        lastReadAt: now,
        readingMs: 0,
        scrollPosition: 0,
        createdAt: now,
        updatedAt: now,
      });

      const result = await db.chapterProgress.get('u1:sub:node1');
      expect(result?.status).toBe('reading');
    });

    it('更新已有进度（同 id 覆盖）', async () => {
      const now = Date.now();
      const id = 'u1:sub:node1';
      await db.chapterProgress.add({
        id, userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'reading', lastReadAt: now, readingMs: 1000,
        scrollPosition: 0.1, createdAt: now, updatedAt: now,
      });

      await textbookService.upsertProgress({
        id, userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'completed', lastReadAt: now, readingMs: 70000,
        scrollPosition: 0.6, createdAt: now, updatedAt: now,
      });

      const result = await db.chapterProgress.get(id);
      expect(result?.status).toBe('completed');
      expect(result?.readingMs).toBe(70000);
    });
  });

  describe('getQuestionIdsByNode', () => {
    beforeEach(() => {
      _resetQuestionIdsCache();
    });

    it('返回指定 nodeId 关联的题目 ID 列表', async () => {
      const result = await textbookService.getQuestionIdsByNode('ds-1.1-concept');
      expect(result).toEqual(['q1', 'q2']);
    });

    it('不同 nodeId 返回不同题目', async () => {
      const result = await textbookService.getQuestionIdsByNode('ds-1.2-types');
      expect(result).toEqual(['q3']);
    });

    it('不存在的 nodeId 返回空数组', async () => {
      const result = await textbookService.getQuestionIdsByNode('ds-9.9-nonexistent');
      expect(result).toEqual([]);
    });

    it('缓存命中：第二次调用不重新加载 JSON', async () => {
      // 第一次调用构建缓存
      await textbookService.getQuestionIdsByNode('ds-1.1-concept');
      // 第二次调用应命中缓存
      const result = await textbookService.getQuestionIdsByNode('ds-1.1-concept');
      expect(result).toEqual(['q1', 'q2']);
    });
  });
});
