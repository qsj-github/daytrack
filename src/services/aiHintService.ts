/**
 * AI 分步提示服务 — RAG 后端编排模式
 * 复用 /api/rag/explain 端点（系统 prompt 是"解析老师"），通过 question 字段区分提示级别
 * 不直接给答案，引导学生思考
 */
import { ragExplain, QuotaError } from './rag/streamService';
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
 * 获取下一级提示 — 调用后端 /api/rag/explain
 */
export async function getNextHint(
  question: PracticeQuestion,
  currentLevel: number,
  _settings: AppSettings,
): Promise<HintLevel | null> {
  if (currentLevel >= 3) return null; // 最多 3 级

  const nextLevel = currentLevel + 1;

  try {
    // 复用 explain 端点，通过 question.text 传递提示级别要求
    const hintPrompt = buildHintPrompt(question, nextLevel);
    const result = await ragExplain(
      {
        text: hintPrompt,
        // 传递原题信息供后端检索和解析使用
        options: question.options,
        answer: question.answer,
        explanation: question.explanation,
      },
      question.subject,
    );

    // 尝试解析 JSON 格式（后端可能返回结构化提示）
    const parsed = tryParseHintJson(result.answer);
    if (parsed) {
      return {
        level: nextLevel,
        hint: parsed.hint || result.answer || '暂无提示',
        reveals: parsed.reveals || '',
      };
    }

    // 非 JSON 格式，直接作为提示文本
    return {
      level: nextLevel,
      hint: result.answer || '暂无提示',
      reveals: '',
    };
  } catch (err) {
    // 额度超限向上抛，由 UI 展示额度提示；其他失败返回 null，
    // 调用方不会推进提示级别、也不会把失败文案当提示展示
    if (err instanceof QuotaError) throw err;
    return null;
  }
}

/**
 * 获取分步引导解析（一次性返回 3 级提示）
 */
export async function getFullHints(
  question: PracticeQuestion,
  settings: AppSettings,
): Promise<HintLevel[]> {
  // 逐级获取（每级独立调用，避免单次请求过长）
  const hints: HintLevel[] = [];
  for (let i = 1; i <= 3; i++) {
    const hint = await getNextHint(question, i - 1, settings);
    if (hint) hints.push(hint);
  }
  return hints;
}

// ==================== 辅助函数 ====================

/** 尝试从 LLM 响应中解析 JSON 格式的提示 */
function tryParseHintJson(text: string): { hint: string; reveals: string } | null {
  try {
    // 提取 JSON 块（兼容 ```json 包裹）
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.hint === 'string') {
      return {
        hint: parsed.hint,
        reveals: typeof parsed.reveals === 'string' ? parsed.reveals : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** 构建提示请求文本（作为 question.text 传给 /explain 端点） */
function buildHintPrompt(question: PracticeQuestion, level: number): string {
  const levelDesc: Record<number, string> = {
    1: '给出一个方向性提示，不涉及具体知识点，只帮学生定位思考方向',
    2: '指出涉及的核心知识点和关键概念，但仍不给出具体解题步骤',
    3: '给出解题思路的关键步骤，但不直接写出最终答案',
  };

  return `请为以下题目给出第 ${level} 级提示（共 3 级），不要直接透露正确答案。
第 ${level} 级的要求：${levelDesc[level]}

题目：${question.question}

请返回 JSON 格式：{"hint": "提示内容", "reveals": "这一步揭示了什么（一句话）"}`;
}
