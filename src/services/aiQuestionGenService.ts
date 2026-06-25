/**
 * AI 出题服务 — RAG 后端编排模式
 * 调用后端 /api/rag/questions 端点，由后端负责检索 + 生成
 * 用量限制由后端统一处理，前端不再调用 recordUsage
 */
import { ragGenerateQuestions } from './rag/streamService';
import type { AppSettings, QuestionType, PracticeQuestion } from '@/types';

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
 * 基于配置生成题目 — 调用后端 /api/rag/questions
 */
export async function generateQuestions(
  config: QuestionGenConfig,
  _settings: AppSettings,
): Promise<GeneratedQuestion[]> {
  // 后端 QuestionsRequest 需要 topic 字段，从 focusPoints 或 chapter 拼接
  const topic = config.focusPoints?.join('、') || config.chapter || config.subject;

  const rawQuestions = await ragGenerateQuestions(topic, config.subject, config.count);

  return rawQuestions.map((q) => ({
    question: q.text || '',
    options: q.options,
    answer: q.answer || '',
    explanation: q.explanation || '',
    difficulty: config.difficulty,
    knowledgePoint: config.chapter || topic,
  }));
}

/**
 * 将 GeneratedQuestion 转换为 PracticeQuestion 格式（保持与旧版兼容）
 */
export function toPracticeQuestion(
  gen: GeneratedQuestion,
  subject: string,
  knowledgePoint: string,
): PracticeQuestion {
  return {
    id: `ai-gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    question: gen.question,
    options: gen.options,
    answer: gen.answer,
    explanation: gen.explanation,
    source: 'ai',
    sourceLabel: 'AI 生成',
    subject,
    chapter: knowledgePoint,
    type: 'choice',
    difficulty: gen.difficulty,
  };
}
