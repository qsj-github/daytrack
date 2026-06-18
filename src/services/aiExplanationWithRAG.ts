import { callAI } from './ai';
import { ragService } from './rag';
import { db } from '../lib/db';
import type { AppSettings, PracticeQuestion, AiExplanation } from '../types';
import type { RAGContext } from './rag/types';
import { canUse, recordUsage, getLimitInfo } from './usageLimitService';

interface EnhancedExplanationOptions {
  useRAG?: boolean;
  ragTopK?: number;
  includeTextbook?: boolean;
  includeSimilar?: boolean;
}

function buildEnhancedPrompt(
  question: PracticeQuestion,
  ragContext: RAGContext | null,
): string {
  let prompt = `请解析这道题。

题目：${question.question}`;

  if (question.options && question.options.length > 0) {
    prompt += `\n选项：${question.options.join(' | ')}`;
  }

  prompt += `\n正确答案：${question.answer}`;

  if (question.explanation) {
    prompt += `\n参考解析：${question.explanation}`;
  }

  if (ragContext && ragContext.combined) {
    prompt += `\n\n相关知识点和教材内容：\n${ragContext.combined}`;
  }

  prompt += `\n\n请简要说明：\n1. 考察了什么知识点\n2. 为什么正确答案是对的，错误选项为什么错`;

  if (ragContext && ragContext.knowledge.length > 0) {
    prompt += `\n3. 引用相关知识点说明`;
  }

  prompt += `\n\n100-200字，用中文。`;

  return prompt;
}

export async function generateEnhancedExplanation(
  question: PracticeQuestion,
  settings: AppSettings,
  options: EnhancedExplanationOptions = {},
): Promise<AiExplanation> {
  const { useRAG = true } = options;

  let ragContext: RAGContext | null = null;

  if (useRAG) {
    try {
      ragContext = await ragService.retrieveContext(
        question.question,
        question.subject,
      );
    } catch (error) {
      console.warn('RAG 检索失败，降级为普通解析:', error);
    }
  }

  const prompt = buildEnhancedPrompt(question, ragContext);
  const response = await callAI(settings, prompt, 1024);

  return {
    id: question.id,
    questionId: question.id,
    explanation: response,
    knowledgePoint: ragContext?.knowledge?.[0] || '',
    createdAt: Date.now(),
  };
}

export async function getOrGenerateEnhancedExplanation(
  question: PracticeQuestion,
  settings: AppSettings,
  options?: EnhancedExplanationOptions,
): Promise<AiExplanation> {
  const cached = await db.aiExplanations.get(question.id);
  if (cached) {
    return cached;
  }

  if (!canUse('explanation')) {
    const info = getLimitInfo('explanation');
    const msg = info.isPaid
      ? 'AI 服务暂时不可用，请稍后重试'
      : `免费用户今日 AI 解析额度已用完（${info.limit} 次/天），升级 PRO 解锁无限用量`;
    throw new Error(msg);
  }

  const exp = await generateEnhancedExplanation(question, settings, options);
  recordUsage('explanation');

  await db.aiExplanations.put(exp);

  return exp;
}
