import { callAI } from './ai';
import { db } from '../lib/db';
import type { AppSettings, PracticeQuestion, AiExplanation } from '../types';
import { canUse, recordUsage, getLimitInfo } from './usageLimitService';

function buildExplanationPrompt(question: PracticeQuestion): string {
  let prompt = `请解析这道题。

题目：${question.question}`;

  if (question.options && question.options.length > 0) {
    prompt += `\n选项：${question.options.join(' | ')}`;
  }

  prompt += `\n正确答案：${question.answer}`;

  if (question.explanation) {
    prompt += `\n参考解析：${question.explanation}`;
  }

  prompt += `\n\n请简要说明：\n1. 考察了什么知识点\n2. 为什么正确答案是对的，错误选项为什么错\n\n100-200字，用中文。`;

  return prompt;
}

export async function generateExplanation(
  question: PracticeQuestion,
  settings: AppSettings
): Promise<AiExplanation> {
  const prompt = buildExplanationPrompt(question);
  const response = await callAI(settings, prompt, 512);

  return {
    id: question.id,
    questionId: question.id,
    explanation: response,
    knowledgePoint: '',
    createdAt: Date.now(),
  };
}

export async function getCachedExplanation(questionId: string): Promise<AiExplanation | undefined> {
  return db.aiExplanations.get(questionId);
}

async function saveExplanation(exp: AiExplanation): Promise<void> {
  await db.aiExplanations.put(exp);
}

export async function getOrGenerateExplanation(
  question: PracticeQuestion,
  settings: AppSettings
): Promise<AiExplanation> {
  const cached = await db.aiExplanations.get(question.id);
  if (cached) {
    return cached;
  }

  // 没有缓存，需要调用AI生成 — 先检查用量限制
  if (!canUse('explanation')) {
    const info = getLimitInfo('explanation');
    const msg = info.isPaid
      ? 'AI 服务暂时不可用，请稍后重试'
      : `免费用户今日 AI 解析额度已用完（${info.limit} 次/天），升级 PRO 解锁无限用量`;
    throw new Error(msg);
  }

  const exp = await generateExplanation(question, settings);
  recordUsage('explanation');
  await saveExplanation(exp);
  return exp;
}
