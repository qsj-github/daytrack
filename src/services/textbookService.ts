import { db } from '@/lib/db';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import type { ChapterProgress } from '@/types';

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
