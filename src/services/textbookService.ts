import { db } from '@/lib/db';
import { api } from './api';
import type { ChapterProgress, TextbookByNodeResponse } from '@/types';

/** 教材内容缓存 TTL：24 小时 */
export const TEXTBOOK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const textbookService = {
  /**
   * 拉取章节内容（带 24h IndexedDB 缓存）。
   * 缓存命中且未过期时不调 API；过期或无缓存时调 API 并刷新缓存。
   */
  async getChapter(subject: string, nodeId: string): Promise<TextbookByNodeResponse> {
    // 1. 检查缓存
    const cached = await db.textbookCache.get(nodeId);
    if (cached && Date.now() - cached.fetchedAt < TEXTBOOK_CACHE_TTL_MS) {
      return cached.response;
    }

    // 2. 调 API
    const response = await api.textbookByNode(subject, nodeId, 0);

    // 3. 写入缓存（静默失败，不阻塞阅读）
    try {
      await db.textbookCache.put({
        nodeId,
        subject,
        response,
        fetchedAt: Date.now(),
      });
    } catch (err) {
      console.warn('textbookCache put failed:', err);
    }

    return response;
  },

  /** 加载更多 chunks（不分页缓存，直接调 API） */
  async getChapterMore(subject: string, nodeId: string, offset: number): Promise<TextbookByNodeResponse> {
    return api.textbookByNode(subject, nodeId, offset);
  },

  /** 按 userId+subjectId 查询所有章节进度 */
  async getProgress(userId: string, subjectId: string): Promise<ChapterProgress[]> {
    return db.chapterProgress
      .where({ userId, subjectId })
      .toArray();
  },

  /** 插入或更新进度（按 id 复合主键去重） */
  async upsertProgress(p: ChapterProgress): Promise<void> {
    await db.chapterProgress.put(p);
  },

  /**
   * 查询章节关联的题目 ID。
   * v1 返回空数组（待 v2 接入 knowledge_tags.json 的题目映射）。
   */
  getQuestionIdsByNode(_nodeId: string): string[] {
    return [];
  },
};
