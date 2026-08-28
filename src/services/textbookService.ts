import { db } from '@/lib/db';
import { api } from './api';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import type { ChapterProgress, TextbookByNodeResponse } from '@/types';

/** 教材内容缓存 TTL：24 小时 */
export const TEXTBOOK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** nodeId → questionIds 映射缓存（首次调用 getQuestionIdsByNode 时构建） */
let _nodeIdToQuestionIdsCache: Map<string, string[]> | null = null;

/** 重置题目映射缓存（仅用于测试） */
export function _resetQuestionIdsCache(): void {
  _nodeIdToQuestionIdsCache = null;
}

/** 加载王道教材题 JSON，构建 nodeId → questionIds 映射 */
async function buildNodeIdToQuestionIdsCache(): Promise<Map<string, string[]>> {
  const cache = new Map<string, string[]>();
  for (const subject of TEXTBOOK_SUBJECTS) {
    try {
      const { default: questions } = await subject.file();
      for (const q of questions) {
        const nid = (q as { nodeId?: string }).nodeId;
        if (nid) {
          let questionIds = cache.get(nid);
          if (!questionIds) {
            questionIds = [];
            cache.set(nid, questionIds);
          }
          questionIds.push(q.id as string);
        }
      }
    } catch (err) {
      console.warn(`Failed to load textbook questions for ${subject.id}:`, err);
    }
  }
  return cache;
}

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
   * 首次调用时加载王道教材题 JSON 并构建 nodeId → questionIds 映射缓存。
   * 后续调用直接查缓存。无 nodeId 的题目跳过。
   */
  async getQuestionIdsByNode(nodeId: string): Promise<string[]> {
    if (!_nodeIdToQuestionIdsCache) {
      _nodeIdToQuestionIdsCache = await buildNodeIdToQuestionIdsCache();
    }
    return _nodeIdToQuestionIdsCache.get(nodeId) ?? [];
  },
};
