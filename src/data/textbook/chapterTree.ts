import dsKnowledgeTags from '@/data/questions/ds_knowledge_tags.json';
import type { ChapterNode } from '@/types';

interface KnowledgeTagEntry {
  id: string;
  label?: string;
  section?: string;
  sectionName?: string;
  keywords?: string[];
}

/**
 * 从 knowledge_tags.json 构建数据结构章节树。
 *
 * knowledge_tags.json 是扁平结构，每个条目含 id/label/section/sectionName/keywords。
 * 通过 section 数字（如 "1.1" → 主章 1）解析为层级。
 */
function buildChapterTree(tags: Record<string, KnowledgeTagEntry>): ChapterNode[] {
  return Object.values(tags).map((tag) => {
    const section: string = tag.section || '';
    const parts = section.split('.');
    const chapterNum = parts.length > 0 ? parseInt(parts[0], 10) || 0 : 0;
    return {
      id: tag.id,
      label: tag.label || tag.sectionName || section,
      section,
      sectionName: tag.sectionName || '',
      keywords: tag.keywords || [],
      level: parts.length > 1 ? 1 : 0,
      chapterNum,
    };
  }).sort((a, b) => {
    // 按 section 数字排序：1.1 < 1.2 < 2.1
    const aParts = a.section.split('.').map(n => parseInt(n, 10) || 0);
    const bParts = b.section.split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
      const aVal = aParts[i] || 0;
      const bVal = bParts[i] || 0;
      if (aVal !== bVal) return aVal - bVal;
    }
    return 0;
  });
}

export const DATA_STRUCTURES_CHAPTERS: ChapterNode[] = buildChapterTree(dsKnowledgeTags);

/** 按主章号分组的章节（用于折叠/展开渲染） */
export const CHAPTERS_BY_NUMBER: Map<number, ChapterNode[]> = (() => {
  const map = new Map<number, ChapterNode[]>();
  for (const node of DATA_STRUCTURES_CHAPTERS) {
    if (!map.has(node.chapterNum)) map.set(node.chapterNum, []);
    map.get(node.chapterNum)!.push(node);
  }
  return map;
})();

/** 获取章节标题（如 chapterNum=1 → "第1章 绪论"） */
export function getChapterTitle(chapterNum: number): string {
  const titles: Record<number, string> = {
    1: '第1章 绪论',
    2: '第2章 线性表',
    3: '第3章 栈、队列和数组',
    4: '第4章 串',
    5: '第5章 树与二叉树',
    6: '第6章 图',
    7: '第7章 查找',
    8: '第8章 排序',
  };
  return titles[chapterNum] || `第${chapterNum}章`;
}

/** 根据 nodeId 查找章节节点 */
export function findChapterById(nodeId: string): ChapterNode | undefined {
  return DATA_STRUCTURES_CHAPTERS.find(c => c.id === nodeId);
}
