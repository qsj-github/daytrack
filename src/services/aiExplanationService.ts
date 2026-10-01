// AI 解析服务 — RAG 后端编排模式
// 移除前端 callAI 调用，改为通过 RAG 后端 /api/rag/explain 生成解析
// 带 TTL 缓存（7 天）+ 手动刷新
import { db } from '../lib/db';
import type { AiExplanation, PracticeQuestion } from '../types';
import { ragExplainStream, QuotaError, type RAGSource, type ExplainQuestion } from './rag/streamService';

const TTL_MS = 7 * 24 * 3600 * 1000; // 7 天

export type { ExplainQuestion };

export interface ExplanationResult {
  explanation: string;
  sources: string[];
  rawSources: RAGSource[];
  fromCache: boolean;
  failed?: boolean;
}

/** 把 RAGSource 数组格式化为可读的来源文本数组 */
function formatSources(sources: RAGSource[]): string[] {
  return sources.map(s =>
    s.metadata?.chapter
      ? `[${s.metadata.source || '来源'}:${s.metadata.chapter}] ${s.text}`
      : s.text,
  );
}

/**
 * 写入缓存：先清理同 questionId + userAnswer 的旧记录（含过期），再写入新记录。
 * 失败仅记日志，不向上抛 — 调用方用 try/catch 隔离，保证解析仍能返回。
 */
async function cacheExplanation(
  question: ExplainQuestion,
  explanation: string,
  sourceTexts: string[],
  rawSources: RAGSource[],
): Promise<void> {
  if (!question.questionId) return;
  const now = Date.now();
  await db.aiExplanations
    .where('questionId').equals(question.questionId)
    .and(r => (r.userAnswer || '') === (question.userAnswer || ''))
    .delete();
  await db.aiExplanations.put({
    id: `exp-${question.questionId}-${now}`,
    questionId: question.questionId,
    userAnswer: question.userAnswer,
    explanation,
    sources: sourceTexts,
    rawSources,
    knowledgePoint: '',
    createdAt: now,
    expiresAt: now + TTL_MS,
  });
}

/** 包裹 cacheExplanation：失败仅记日志，不影响调用方返回解析结果 */
async function writeCacheSafely(
  question: ExplainQuestion,
  explanation: string,
  sourceTexts: string[],
  rawSources: RAGSource[],
): Promise<void> {
  try {
    await cacheExplanation(question, explanation, sourceTexts, rawSources);
  } catch (err) {
    console.error('[aiExplanation] 缓存写入失败:', err);
  }
}

/** 查询未过期的缓存（按 questionId + userAnswer 组合 key） */
async function getCachedExplanation(
  questionId: string | undefined,
  userAnswer?: string,
): Promise<AiExplanation | undefined> {
  if (!questionId) return undefined;
  const now = Date.now();
  return db.aiExplanations
    .where('questionId').equals(questionId)
    .and(r =>
      r.expiresAt > now &&
      (r.userAnswer || '') === (userAnswer || ''),
    )
    .first();
}

/** 获取解析：题库自带解析优先（免费/标准/零延迟）→ 缓存 → RAG 流式生成 */
export async function getExplanation(question: ExplainQuestion): Promise<ExplanationResult> {
  // 0. 题库自带解析（如真题 JSON 的 explanation）优先返回，不消耗 LLM 配额
  //    实测真题自带解析覆盖率 99%+，这是最大的 AI 调用降本点
  if (question.explanation && question.explanation.trim()) {
    return {
      explanation: question.explanation,
      sources: [],
      rawSources: [],
      fromCache: true, // 语义：无需调用 AI 生成
    };
  }
  if (!question.questionId) {
    return { explanation: '', sources: [], rawSources: [], fromCache: false, failed: true };
  }
  // 1. 查缓存
  const cached = await getCachedExplanation(question.questionId, question.userAnswer);
  if (cached) {
    return {
      explanation: cached.explanation,
      sources: cached.sources || [],
      rawSources: cached.rawSources || [],
      fromCache: true,
    };
  }

  // 2. 流式生成
  try {
    const { explanation, sources } = await ragExplainStream(question);
    const sourceTexts = formatSources(sources);

    // 写缓存（失败不阻塞返回 — 错误被 writeCacheSafely 捕获，解析仍能返回）
    await writeCacheSafely(question, explanation, sourceTexts, sources);

    return {
      explanation,
      sources: sourceTexts,
      rawSources: sources,
      fromCache: false,
    };
  } catch (err) {
    // QuotaError 向上抛，让 UI 显示额度提示
    if (err instanceof QuotaError) throw err;
    console.error('[aiExplanation] 生成失败:', err);
    return {
      explanation: '',
      sources: [],
      rawSources: [],
      fromCache: false,
      failed: true,
    };
  }
}

/** 强制刷新：删除缓存后重新生成 */
export async function refreshExplanation(question: ExplainQuestion): Promise<ExplanationResult> {
  if (!question.questionId) {
    return { explanation: '', sources: [], rawSources: [], fromCache: false, failed: true };
  }
  await db.aiExplanations
    .where('questionId').equals(question.questionId)
    .and(r => (r.userAnswer || '') === (question.userAnswer || ''))
    .delete();

  try {
    const { explanation, sources } = await ragExplainStream(question);
    const sourceTexts = formatSources(sources);

    await writeCacheSafely(question, explanation, sourceTexts, sources);

    return { explanation, sources: sourceTexts, rawSources: sources, fromCache: false };
  } catch (err) {
    if (err instanceof QuotaError) throw err;
    console.error('[aiExplanation] 刷新失败:', err);
    return { explanation: '', sources: [], rawSources: [], fromCache: false, failed: true };
  }
}

/**
 * 清扫全库过期的解析缓存（启动时调用一次）。
 * 原先过期条目只能在同 questionId+userAnswer 命中时被覆盖，冷门题目的过期数据长期占库；
 * 此处按 expiresAt 索引全库删除，返回删除条数。
 */
export async function sweepExpiredExplanations(): Promise<number> {
  try {
    return await db.aiExplanations.where('expiresAt').belowOrEqual(Date.now()).delete();
  } catch (err) {
    console.error('[aiExplanation] 过期清扫失败:', err);
    return 0;
  }
}

/** 兼容旧调用方：仅查询未过期缓存（取最新一条）。
 * 注意：旧签名不含 userAnswer，无法按作答区分，调用方仅用于判断“是否有缓存”。 */
export async function getCachedExplanationLegacy(questionId: string): Promise<AiExplanation | undefined> {
  const now = Date.now();
  const rows = await db.aiExplanations
    .where('questionId').equals(questionId)
    .and(r => r.expiresAt > now)
    .toArray();
  rows.sort((a, b) => b.createdAt - a.createdAt);
  return rows[0];
}

/**
 * 兼容旧调用方：接受 PracticeQuestion + settings，返回 AiExplanation 格式。
 * settings 参数已不再使用（RAG 后端自行读取配置），保留形参以兼容旧签名。
 */
export async function getOrGenerateExplanationCompat(
  question: PracticeQuestion,
  _settings?: unknown,
): Promise<AiExplanation> {
  const result = await getExplanation({
    questionId: question.id,
    text: question.question,
    options: question.options,
    answer: question.answer,
    subject: question.subject,
    chapter: question.chapter,
  });
  const now = Date.now();
  return {
    id: `exp-${question.id}-${now}`,
    questionId: question.id,
    explanation: result.explanation,
    knowledgePoint: '',
    sources: result.sources,
    rawSources: result.rawSources,
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
}
