import type { PracticeQuestion } from '@/types';

/**
 * 从题目 ID 提取原始题号（exam-xxx-047 → 47），失败返回 null
 */
function extractQuestionNum(id: string): number | null {
  const m = id.match(/-(\d+)$/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * 解析当前阅读题在 passage 中对应的段落索引（0-based）。
 *
 * 优先级：
 * 1. 题目数据 `answerLocator.paragraphIndex`（新数据精确标注字段，优先使用）
 * 2. 篇内线性插值降级：同 section 的题按题号排序，当前题在组内的相对位置 →
 *    映射到段落区间（第 1 题 → 第 0 段，末题 → 末段；组内仅有 1 题时归 0 段）
 *
 * 返回 null 表示无法定位（调用方不做高亮，功能优雅降级）。
 */
export function resolveParagraphIndex(
  current: PracticeQuestion,
  sameSectionQuestions: PracticeQuestion[],
  paragraphCount: number,
): number | null {
  if (paragraphCount <= 0) return null;

  // 优先：数据精确标注
  const located = current.answerLocator?.paragraphIndex;
  if (located != null) {
    return located >= 0 && located < paragraphCount ? located : null;
  }

  // 降级：篇内线性插值（仅统计同 section 的题，避免跨篇错位）
  if (!current.section) return null;
  const group = sameSectionQuestions
    .filter(q => q.section === current.section)
    .map(q => ({ q, num: extractQuestionNum(q.id) }))
    .filter((x): x is { q: PracticeQuestion; num: number } => x.num != null)
    .sort((a, b) => a.num - b.num);
  if (group.length === 0) return null;

  const curNum = extractQuestionNum(current.id);
  if (curNum == null) return null;

  const first = group[0]?.num;
  const last = group[group.length - 1]?.num;
  if (first == null || last == null || last <= first) return 0;

  const ratio = (curNum - first) / (last - first);
  const idx = Math.round(ratio * (paragraphCount - 1));
  return Math.min(Math.max(idx, 0), paragraphCount - 1);
}
