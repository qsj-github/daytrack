/**
 * AI 出题服务
 * 基于错题、PDF 内容、知识点自动生成练习题
 */
import { callAI, extractJsonFromResponse } from './ai';
import type { PracticeQuestion, AppSettings, QuestionType } from '@/types';
import { canUse, recordUsage, getLimitInfo } from './usageLimitService';

// ==================== 类型 ====================

export interface QuestionGenConfig {
  subject: string;
  chapter?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  type: QuestionType;
  count: number;
  /** 源文本（PDF 摘要等），为空则基于知识点出题 */
  sourceText?: string;
  /** 重点知识点 */
  focusPoints?: string[];
}

export interface GeneratedQuestion {
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
  knowledgePoint: string;
}

// ==================== 核心函数 ====================

/**
 * 基于配置生成题目
 */
export async function generateQuestions(
  config: QuestionGenConfig,
  settings: AppSettings,
): Promise<GeneratedQuestion[]> {
  if (!canUse('question-gen')) {
    const info = getLimitInfo('question-gen');
    const msg = info.isPaid
      ? 'AI 服务暂时不可用，请稍后重试'
      : `免费用户今日 AI 出题额度已用完（${info.limit} 次/天），升级 PRO 解锁无限用量`;
    throw new Error(msg);
  }

  const prompt = buildGenPrompt(config);

  try {
    const response = await callAI(settings, prompt);
    const parsed = extractJsonFromResponse(response);
    if (parsed && Array.isArray(parsed.questions)) {
      recordUsage('question-gen');
      return (parsed.questions as GeneratedQuestion[]).map((q) => ({
        question: q.question || '',
        options: q.options,
        answer: q.answer || '',
        explanation: q.explanation || '',
        difficulty: q.difficulty || config.difficulty,
        knowledgePoint: q.knowledgePoint || config.chapter || '',
      }));
    }
    return [];
  } catch (err) {
    console.error('[aiQuestionGenService] 生成题目失败:', err);
    return [];
  }
}

/**
 * 基于错题生成同类练习题
 */
export async function generateSimilarQuestions(
  wrongQuestion: PracticeQuestion,
  settings: AppSettings,
  count: number = 3,
): Promise<GeneratedQuestion[]> {
  return generateQuestions({
    subject: wrongQuestion.subject,
    chapter: wrongQuestion.chapter,
    difficulty: wrongQuestion.difficulty,
    type: wrongQuestion.type,
    count,
    focusPoints: [wrongQuestion.chapter || ''],
  }, settings);
}

/**
 * 基于 PDF 内容出题
 */
export async function generateFromPDF(
  subject: string,
  chapter: string,
  pdfText: string,
  settings: AppSettings,
  count: number = 5,
): Promise<GeneratedQuestion[]> {
  return generateQuestions({
    subject,
    chapter,
    difficulty: 'medium',
    type: 'choice',
    count,
    sourceText: pdfText.slice(0, 3000), // 限制长度
  }, settings);
}

/**
 * 将生成的题目转为 PracticeQuestion 格式并保存
 */
export function toPracticeQuestion(
  gen: GeneratedQuestion,
  subject: string,
  chapter: string,
): PracticeQuestion {
  return {
    id: `ai-gen-${crypto.randomUUID()}`,
    type: 'choice',
    question: gen.question,
    options: gen.options,
    answer: gen.answer,
    explanation: gen.explanation,
    source: 'ai',
    sourceLabel: 'AI 生成',
    subject,
    chapter,
    difficulty: gen.difficulty,
  };
}

// ==================== Prompt 构建 ====================

function buildGenPrompt(config: QuestionGenConfig): string {
  const typeDesc: Record<string, string> = {
    'choice': '单项选择题（4 选 1）',
    'multi-choice': '多项选择题',
    'fill-blank': '填空题',
    'short-answer': '简答题',
    'judgment': '判断题（正确/错误）',
    'essay': '论述题',
    'reading-comp': '阅读理解题',
    'math-problem': '计算题',
  };

  let prompt = `你是一位专业的考研 408 出题专家。请生成 ${config.count} 道练习题。

## 出题要求
- 学科：${config.subject}
${config.chapter ? `- 章节：${config.chapter}` : ''}
- 难度：${config.difficulty}
- 题型：${typeDesc[config.type] || config.type}
`;

  if (config.sourceText) {
    prompt += `\n## 参考内容\n${config.sourceText}\n`;
  }

  if (config.focusPoints && config.focusPoints.length > 0) {
    prompt += `\n## 重点知识点\n${config.focusPoints.join('、')}\n`;
  }

  prompt += `
## 输出要求
1. 题目要符合考研 408 真题风格
2. 选项要有干扰性，不能太明显
3. 解析要详细，包含知识点回顾

请严格按以下 JSON 格式返回：
{
  "questions": [
    {
      "question": "题目内容",
      "options": ["A. 选项1", "B. 选项2", "C. 选项3", "D. 选项4"],
      "answer": "A",
      "explanation": "详细解析...",
      "difficulty": "${config.difficulty}",
      "knowledgePoint": "涉及的知识点"
    }
  ]
}`;

  return prompt;
}
