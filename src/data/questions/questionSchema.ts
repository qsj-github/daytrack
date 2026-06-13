import { z } from 'zod';

// ──────────────────── Zod Schema ────────────────────

/** 题型枚举 */
const QuestionTypeSchema = z.enum([
  'choice', 'multi-choice', 'fill-blank', 'short-answer',
  'judgment', 'essay', 'reading-comp', 'math-problem',
]);

/** 难度枚举（接受数字或字符串，运行时归一化） */
const DifficultySchema = z.union([
  z.number().int().min(1).max(5),
  z.enum(['easy', 'medium', 'hard']),
]);

/** 单道题目原始 JSON schema（宽松校验，容忍可选字段缺失） */
export const RawQuestionSchema = z.object({
  id: z.string().min(1, 'id 不能为空'),
  type: QuestionTypeSchema.default('choice'),
  question: z.string().min(1, '题干不能为空'),
  // options: null → undefined，兼容 OCR JSON 中常见的 null
  options: z.array(z.string()).nullable().transform(v => v ?? undefined).optional(),
  // answer: 可以是 string / number / string[] / null / undefined
  answer: z.union([
    z.string(),
    z.number(),
    z.array(z.string()),
    z.null(),
    z.undefined(),
  ]).transform(v => {
    if (v == null) return '';
    if (Array.isArray(v)) return v.join('; '); // 数学题多步骤答案
    return String(v).trim();
  }),
  explanation: z.string().nullable().transform(v => v ?? undefined).optional(),
  subject: z.string().optional(),
  chapter: z.string().optional(),
  nodeId: z.string().optional(),
  difficulty: DifficultySchema.optional(),
  year: z.number().int().optional(),
  source: z.enum(['textbook', 'exam', 'ai']).optional(),
  sourceLabel: z.string().optional(),
  // 宽容：忽略未知字段
  status: z.string().optional(),
}).passthrough();

/** 整个 JSON 文件的 schema：必须是数组 */
export const RawQuestionArraySchema = z.array(RawQuestionSchema);

export type RawQuestion = z.infer<typeof RawQuestionSchema>;

// ──────────────────── 校验结果 ────────────────────

export interface ValidationResult {
  valid: RawQuestion[];
  invalid: Array<{ index: number; id?: string; errors: string[] }>;
  total: number;
}

/**
 * 校验整个题目数组，不中断。
 * 逐题校验，合法/非法分开收集。
 */
export function validateQuestions(data: unknown, sourceLabel: string): ValidationResult {
  const result: ValidationResult = { valid: [], invalid: [], total: 0 };

  // 先检查是不是数组
  if (!Array.isArray(data)) {
    result.invalid.push({
      index: -1,
      errors: [`JSON 根类型不是数组，实际类型: ${typeof data}`],
    });
    return result;
  }

  result.total = data.length;

  for (let i = 0; i < data.length; i++) {
    const parsed = RawQuestionSchema.safeParse(data[i]);
    if (parsed.success) {
      result.valid.push(parsed.data);
    } else {
      const raw = data[i] as Record<string, unknown>;
      result.invalid.push({
        index: i,
        id: typeof raw?.id === 'string' ? raw.id : undefined,
        errors: parsed.error.issues.map(
          issue => `${issue.path.join('.')}: ${issue.message}`
        ),
      });
    }
  }

  return result;
}
