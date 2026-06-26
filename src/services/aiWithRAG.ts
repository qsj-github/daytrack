// RAG AI 服务 — 后端编排模式
// 移除前端 prompt 拼接和 RAG 检索逻辑，改为调用后端 /api/rag/* 端点
import { ragChat } from './rag/streamService';
import type { AppSettings } from '../types';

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
