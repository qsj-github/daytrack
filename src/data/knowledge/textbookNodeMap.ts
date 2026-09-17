import { getChaptersByNumber } from '@/data/textbook/chapterTree';
import type { KnowledgeNode } from '../../types';

/**
 * 知识图谱章级节点 → 王道教材主章号映射。
 *
 * 图谱树与教材章节 id 体系不同，且数据结构科目的章号错位
 * （图谱"第1章 线性表"对应教材第2章；教材第1章绪论、第4章串图谱未收录）。
 * 操作系统/组成原理/计算机网络三科章号一一对应。
 */
const CHAPTER_TO_TEXTBOOK: Record<string, number> = {
  // 数据结构
  'ds-1-1': 2,
  'ds-2': 3,
  'ds-3': 5,
  'ds-4': 6,
  'ds-5': 7,
  'ds-6': 8,
  // 操作系统
  'os-1-1': 1,
  'os-2': 2,
  'os-3': 3,
  'os-4': 4,
  'os-5': 5,
  // 组成原理
  'co-1-1': 1,
  'co-2': 2,
  'co-3': 3,
  'co-4': 4,
  'co-5': 5,
  'co-6': 6,
  'co-7': 7,
  // 计算机网络
  'cn-1-1': 1,
  'cn-2': 2,
  'cn-3': 3,
  'cn-4': 4,
  'cn-5': 5,
  'cn-6': 6,
};

/** 归一化文本用于小节名匹配：去空白 + 小写 */
function normalizeLabel(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase();
}

/**
 * 找到知识点对应的教材章节 nodeId（TextbookPage 路由用）。
 *
 * - 根节点 → 教材第一个小节
 * - 章级节点 → 映射章的第一个小节
 * - 叶节点 → 先在所属章内按 label 与小节名/关键词互含匹配，
 *   未命中回退到所属章第一个小节（保证按钮始终可用）
 * - 找不到任何映射时返回 null（调用方隐藏跳转入口）
 */
export function findTextbookNodeId(
  subject: string,
  node: KnowledgeNode,
  tree: KnowledgeNode[],
): string | null {
  const byNumber = getChaptersByNumber(subject);
  const allSections = [...byNumber.values()].flat();
  if (allSections.length === 0) return null;

  if (node.level === 0) {
    return allSections[0]?.id ?? null;
  }

  // 向上找章级节点（level 1）
  let chapterNode = node.level === 1 ? node : null;
  let cursor: KnowledgeNode | undefined = node;
  while (!chapterNode && cursor?.parentId) {
    cursor = tree.find(n => n.id === cursor?.parentId);
    if (cursor?.level === 1) chapterNode = cursor;
  }
  if (!chapterNode) return null;

  const chapterNum = CHAPTER_TO_TEXTBOOK[chapterNode.id];
  if (chapterNum === undefined) return null;

  const chapterSections = byNumber.get(chapterNum) ?? [];
  if (chapterSections.length === 0) return null;

  if (node.level >= 2 && node.label) {
    const label = normalizeLabel(node.label);
    const matched = chapterSections.find(section => {
      if (!section.sectionName) return false;
      const sectionName = normalizeLabel(section.sectionName);
      if (sectionName.includes(label) || (label.length >= 2 && label.includes(sectionName))) return true;
      return (section.keywords ?? []).some(kw => {
        const nk = normalizeLabel(kw);
        return nk === label || (nk.length >= 2 && (nk.includes(label) || label.includes(nk)));
      });
    });
    if (matched) return matched.id;
  }

  return chapterSections[0]?.id ?? null;
}
