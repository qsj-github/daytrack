/**
 * 题目智能校验服务
 *
 * 功能：
 * 1. 重复检测：基于 Jaccard 相似度去重（阈值 85%）
 * 2. 格式规范化：自动修正标点、空格、换行
 * 3. 完整性校验：检查必填字段
 *
 * 使用场景：题库导入时的预检流程
 */

import type { PracticeQuestion } from '../types';
import { tokenize } from './bm25';

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  duplicateId?: string;
  normalized?: PracticeQuestion;
}

/**
 * Jaccard 相似度：两个集合交集 / 并集
 * 用于检测题目文本是否高度相似
 */
function jaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 && tokensB.size === 0) return 1;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * 格式规范化
 * 统一标点符号、去除多余空白、规范化换行
 */
function normalizeText(text: string): string {
  return text
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/，/g, ',')
    .replace(/。/g, '.')
    .replace(/\s+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeQuestion(q: PracticeQuestion): PracticeQuestion {
  return {
    ...q,
    question: normalizeText(q.question),
    answer: normalizeText(q.answer),
    explanation: q.explanation ? normalizeText(q.explanation) : q.explanation,
    options: q.options?.map(normalizeText),
  };
}

/**
 * 校验单道题目
 */
export function validateQuestion(
  question: PracticeQuestion,
  existingQuestions: PracticeQuestion[],
  options: { similarityThreshold?: number } = {}
): ValidationResult {
  const { similarityThreshold = 0.85 } = options;
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. 必填字段校验
  if (!question.question.trim()) errors.push('题目内容不能为空');
  if (!question.answer.trim()) errors.push('答案不能为空');
  if (!question.subject) warnings.push('缺少学科分类');

  if (question.type === 'choice' && (!question.options || question.options.length < 2)) {
    warnings.push('选择题应至少有 2 个选项');
  }

  // 2. 重复检测
  const normalizedQ = normalizeText(question.question);
  for (const existing of existingQuestions) {
    if (existing.subject !== question.subject) continue;
    const similarity = jaccardSimilarity(normalizedQ, normalizeText(existing.question));
    if (similarity > similarityThreshold) {
      return {
        isValid: false,
        errors: [`与已有题目重复（相似度 ${(similarity * 100).toFixed(0)}%）`],
        warnings,
        duplicateId: existing.id,
      };
    }
  }

  const normalized = normalizeQuestion(question);
  const hasFormatChange = normalized.question !== question.question
    || normalized.answer !== question.answer
    || JSON.stringify(normalized.options) !== JSON.stringify(question.options);

  if (hasFormatChange) {
    warnings.push('已自动规范化格式（标点/空格/换行）');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    normalized: hasFormatChange ? normalized : undefined,
  };
}

/**
 * 批量校验题目
 */
export function validateBatch(
  questions: PracticeQuestion[],
  existingQuestions: PracticeQuestion[]
): {
  valid: PracticeQuestion[];
  invalid: { question: PracticeQuestion; result: ValidationResult }[];
  duplicates: number;
} {
  const valid: PracticeQuestion[] = [];
  const invalid: { question: PracticeQuestion; result: ValidationResult }[] = [];
  let duplicates = 0;

  const merged = [...existingQuestions];

  for (const q of questions) {
    const result = validateQuestion(q, merged);
    if (result.isValid) {
      const normalized = result.normalized || q;
      valid.push(normalized);
      merged.push(normalized);
    } else {
      if (result.duplicateId) duplicates++;
      invalid.push({ question: q, result });
    }
  }

  return { valid, invalid, duplicates };
}

/**
 * 自动评估题目难度（基于文本特征）
 *
 * 启发式规则：
 * - 选项中出现数字/公式 → 偏难
 * - 题目长度 > 200 字 → 偏难
 * - 含"下列说法正确/错误" → 中等
 * - 含"以下哪个" → 简单
 */
export function estimateDifficulty(question: PracticeQuestion): PracticeQuestion['difficulty'] {
  const q = question.question;
  const hasFormula = /[=∑∫∂√±×÷]/.test(q) || /\d+[.]\d+/.test(q);
  const isLong = q.length > 200;
  const isMultipleJudgment = /下列说法.*[正确错误]/.test(q);
  const isSimpleSelect = /以下哪个/.test(q) || /哪一个/.test(q);

  if (hasFormula && isLong) return 'hard';
  if (isLong || hasFormula) return 'medium';
  if (isMultipleJudgment) return 'medium';
  if (isSimpleSelect) return 'easy';
  return 'medium';
}
