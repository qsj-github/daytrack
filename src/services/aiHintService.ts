/**
 * AI 分步提示服务
 * 不直接给答案，引导学生思考
 */
import { callAI } from './ai';
import type { PracticeQuestion, AppSettings } from '@/types';

// ==================== 类型 ====================

export interface HintLevel {
  level: number;    // 1-3
  hint: string;
  reveals: string;  // 这一步揭示了什么
}

export interface HintSession {
  questionId: string;
  hints: HintLevel[];
  currentLevel: number;  // 0 = 未给提示，1-3 = 已给几级
}

// ==================== 核心函数 ====================

/**
 * 获取下一级提示
 */
export async function getNextHint(
  question: PracticeQuestion,
  currentLevel: number,
  settings: AppSettings,
): Promise<HintLevel | null> {
  if (currentLevel >= 3) return null; // 最多 3 级

  const nextLevel = currentLevel + 1;
  const prompt = buildHintPrompt(question, nextLevel);

  try {
    const response = await callAI(settings, prompt);
    const parsed = JSON.parse(response);
    return {
      level: nextLevel,
      hint: parsed.hint || '暂无提示',
      reveals: parsed.reveals || '',
    };
  } catch {
    // JSON 解析失败，尝试直接用文本作为提示
    try {
      const response = await callAI(settings, prompt);
      return {
        level: nextLevel,
        hint: response,
        reveals: '',
      };
    } catch {
      return {
        level: nextLevel,
        hint: '暂时无法获取提示，请稍后重试',
        reveals: '',
      };
    }
  }
}

/**
 * 获取分步引导解析（一次性返回 3 级提示）
 */
export async function getFullHints(
  question: PracticeQuestion,
  settings: AppSettings,
): Promise<HintLevel[]> {
  const prompt = buildFullHintPrompt(question);

  try {
    const response = await callAI(settings, prompt);
    const parsed = JSON.parse(response);
    if (Array.isArray(parsed.hints)) {
      return parsed.hints.map((h: { hint: string; reveals: string }, i: number) => ({
        level: i + 1,
        hint: h.hint || '',
        reveals: h.reveals || '',
      }));
    }
  } catch {
    // fallback
  }

  // Fallback: 逐级获取
  const hints: HintLevel[] = [];
  for (let i = 1; i <= 3; i++) {
    const hint = await getNextHint(question, i - 1, settings);
    if (hint) hints.push(hint);
  }
  return hints;
}

// ==================== Prompt 构建 ====================

function buildHintPrompt(question: PracticeQuestion, level: number): string {
  const levelDesc: Record<number, string> = {
    1: '给出一个方向性提示，不涉及具体知识点，只帮学生定位思考方向',
    2: '指出涉及的核心知识点和关键概念，但仍不给出具体解题步骤',
    3: '给出解题思路的关键步骤，但不直接写出最终答案',
  };

  return `你是一位善于引导的考研辅导老师。学生正在做一道题，需要提示。

## 题目信息
- 学科：${question.subject}
- 章节：${question.chapter || '未知'}
- 题目：${question.question}
${question.options ? `- 选项：${question.options.join(' | ')}` : ''}

## 提示要求
请给出第 ${level} 级提示（共 3 级）。
第 ${level} 级的要求：${levelDesc[level]}

**重要**：不要直接透露正确答案！

请严格按以下 JSON 格式返回：
{
  "hint": "提示内容",
  "reveals": "这一步揭示了什么（一句话）"
}`;
}

function buildFullHintPrompt(question: PracticeQuestion): string {
  return `你是一位善于引导的考研辅导老师。请为以下题目设计 3 级递进提示。

## 题目信息
- 学科：${question.subject}
- 章节：${question.chapter || '未知'}
- 题目：${question.question}
${question.options ? `- 选项：${question.options.join(' | ')}` : ''}

## 3 级提示设计
1. 方向性提示（不涉及具体知识点）
2. 核心知识点提示（指出关键概念）
3. 解题思路提示（关键步骤，不给最终答案）

**重要**：不要直接透露正确答案！

请严格按以下 JSON 格式返回：
{
  "hints": [
    { "hint": "第1级提示", "reveals": "揭示了什么" },
    { "hint": "第2级提示", "reveals": "揭示了什么" },
    { "hint": "第3级提示", "reveals": "揭示了什么" }
  ]
}`;
}
