// RAG AI 服务 — 后端编排模式
// 移除前端 prompt 拼接和 RAG 检索逻辑，改为调用后端 /api/rag/* 端点
import { ragGenerateQuestions, ragExplain, ragChat } from './rag/streamService';
import type { AppSettings, PracticeQuestion } from '../types';

/** AI 出题（RAG 增强）— 调用后端 /api/rag/questions */
export async function generateQuestionsWithRAG(
  topic: string,
  _settings: AppSettings,
  subject?: string,
  count: number = 5,
): Promise<PracticeQuestion[]> {
  const questions = await ragGenerateQuestions(topic, subject, count);
  return questions.map((q, idx) => ({
    id: `ai-rag-${Date.now()}-${idx}`,
    type: 'choice' as const,
    question: q.text,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
    source: 'ai' as const,
    subject: subject || 'general',
    difficulty: 'medium' as PracticeQuestion['difficulty'],
  }));
}

/** AI 提示（RAG 增强）— 调用后端 /api/rag/explain */
export async function generateHintsWithRAG(
  question: PracticeQuestion,
  _settings: AppSettings,
  _hintLevel: number = 1,
): Promise<string> {
  const result = await ragExplain(
    {
      text: question.question,
      options: question.options,
      answer: question.answer,
      explanation: question.explanation,
    },
    question.subject,
  );
  return result.answer;
}

/** 知识问答（RAG 增强）— 调用后端 /api/rag/chat */
export async function answerKnowledgeQuestion(
  userQuery: string,
  _settings: AppSettings,
  subject?: string,
): Promise<{ answer: string; sources: string[] }> {
  const result = await ragChat(userQuery, subject, []);
  return {
    answer: result.answer,
    sources: result.sources.map((s) => s.text),
  };
}
