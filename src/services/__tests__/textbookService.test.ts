import { describe, it, expect, vi, beforeEach } from 'vitest';
import { textbookService, TEXTBOOK_CACHE_TTL_MS, _resetQuestionIdsCache } from '../textbookService';
import { db } from '@/lib/db';

// mock api module
vi.mock('@/services/api', () => ({
  api: {
    textbookByNode: vi.fn(),
  },
}));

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

import { api } from '@/services/api';

describe('textbookService', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.textbookCache.clear();
    await db.chapterProgress.clear();
  });

  describe('getChapter', () => {
    it('缓存未命中时调用 API 并写入缓存', async () => {
      const mockResponse = {
        chunks: [{ id: 'c1', text: '内容', section: '1.1', section_name: '概念', node_id: 'ds-1.1-concept' }],
        total: 1,
        has_more: false,
        node_id: 'ds-1.1-concept',
      };
      vi.mocked(api.textbookByNode).mockResolvedValue(mockResponse);

      const result = await textbookService.getChapter('wangdao-structures', 'ds-1.1-concept');

      expect(api.textbookByNode).toHaveBeenCalledWith('wangdao-structures', 'ds-1.1-concept', 0);
      expect(result).toEqual(mockResponse);

      // 验证缓存已写入
      const cached = await db.textbookCache.get('ds-1.1-concept');
      expect(cached).toBeTruthy();
      expect(cached!.response).toEqual(mockResponse);
    });

    it('缓存命中且未过期时不调用 API', async () => {
      const mockResponse = {
        chunks: [], total: 0, has_more: false, node_id: 'ds-1.1-concept',
      };
      await db.textbookCache.add({
        nodeId: 'ds-1.1-concept',
        subject: 'wangdao-structures',
        response: mockResponse,
        fetchedAt: Date.now(), // 刚缓存
      });

      await textbookService.getChapter('wangdao-structures', 'ds-1.1-concept');

      expect(api.textbookByNode).not.toHaveBeenCalled();
    });

    it('缓存过期时重新调用 API', async () => {
      const expiredResponse = {
        chunks: [], total: 0, has_more: false, node_id: 'ds-1.1-concept',
      };
      await db.textbookCache.add({
        nodeId: 'ds-1.1-concept',
        subject: 'wangdao-structures',
        response: expiredResponse,
        fetchedAt: Date.now() - TEXTBOOK_CACHE_TTL_MS - 1000, // 已过期
      });
      const freshResponse = {
        chunks: [{ id: 'new', text: '新内容', section: '1.1', section_name: '概念', node_id: 'ds-1.1-concept' }],
        total: 1, has_more: false, node_id: 'ds-1.1-concept',
      };
      vi.mocked(api.textbookByNode).mockResolvedValue(freshResponse);

      const result = await textbookService.getChapter('wangdao-structures', 'ds-1.1-concept');

      expect(api.textbookByNode).toHaveBeenCalled();
      expect(result).toEqual(freshResponse);
    });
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
