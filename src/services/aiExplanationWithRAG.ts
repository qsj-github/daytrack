// RAG 题目解析服务 — 后端编排模式
// 移除前端 prompt 拼接和 RAG 检索逻辑，改为调用后端 /api/rag/explain 端点
// 保留 IndexedDB 缓存逻辑，用量限制由后端处理
import { ragExplain } from './rag/streamService';
import { db } from '../lib/db';
import type { AppSettings, PracticeQuestion, AiExplanation } from '../types';

interface EnhancedExplanationOptions {
  useRAG?: boolean;
  ragTopK?: number;
  includeTextbook?: boolean;
  includeSimilar?: boolean;
}

/** 生成增强解析 — 调用后端 /api/rag/explain */
export async function generateEnhancedExplanation(
  question: PracticeQuestion,
  _settings: AppSettings,
  _options: EnhancedExplanationOptions = {},
): Promise<AiExplanation> {
  const result = await ragExplain(
    {
      text: question.question,
      options: question.options,
      answer: question.answer,
      explanation: question.explanation,
    },
    question.subject,
  );

  return {
    id: question.id,
    questionId: question.id,
    explanation: result.answer,
    knowledgePoint: result.sources[0]?.text || '',
    sources: result.sources.map(s => s.metadata?.chapter ? `[${s.metadata.source || '来源'}:${s.metadata.chapter}] ${s.text}` : s.text),
    rawSources: result.sources,
    createdAt: Date.now(),
    expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
  };
}

/** 获取或生成增强解析 — 保留缓存逻辑，AI 调用改为后端 */
export async function getOrGenerateEnhancedExplanation(
  question: PracticeQuestion,
  settings: AppSettings,
  options?: EnhancedExplanationOptions,
): Promise<AiExplanation> {
  // 保留 IndexedDB 缓存逻辑（仅未过期缓存命中才返回，与 aiExplanationService 行为一致）
  const cached = await db.aiExplanations.get(question.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  // AI 调用改为后端，用量限制由后端处理
  // 429 错误由 ragExplain 抛出带额度信息的错误
  const exp = await generateEnhancedExplanation(question, settings, options);

  await db.aiExplanations.put(exp);

  return exp;
}
