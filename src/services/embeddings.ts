/**
 * Embedding API 适配层
 *
 * 统一抽象 Claude / OpenAI 的文本向量化接口
 * 将文本转为 1536 维向量，用于 RAG 语义检索
 *
 * 设计说明：
 * - 复用 useSettingsStore 中已选定的 AI Provider 和 API Key
 * - Claude / OpenAI 的 Embedding API 调用方式不同，但返回的向量维度一致（1536 维）
 * - 扩展性：如需添加新 Provider，只需在此文件追加 xxxWithXXX() 函数
 */

import { type AppSettings } from '../types';
import { isAnthropicFormat, normalizeApiUrl } from './ai';

/**
 * 将文本向量化
 * @param text 要向量化的文本
 * @param settings 用户设置（Provider、API Key、Model）
 * @returns 1536 维向量（number[]）
 */
export async function getEmbedding(text: string, settings: AppSettings): Promise<number[]> {
  const baseUrl = getEmbeddingBaseUrl(settings);
  const corsProxyUrl = settings.corsProxyUrl;

  if (isAnthropicFormat(settings)) {
    return embedWithClaude(text, settings.aiApiKey, baseUrl, settings.aiModel, corsProxyUrl);
  } else {
    return embedWithOpenAI(text, settings.aiApiKey, baseUrl, settings.aiModel, corsProxyUrl);
  }
}

function getEmbeddingBaseUrl(settings: AppSettings): string {
  switch (settings.aiProvider) {
    case 'claude':
      return 'https://api.anthropic.com/v1';
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'custom':
      return normalizeApiUrl(settings.aiCustomBaseUrl || 'https://api.openai.com/v1');
    default:
      return 'https://api.anthropic.com/v1';
  }
}

async function embedWithClaude(
  text: string,
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  corsProxyUrl?: string
): Promise<number[]> {
  const url = corsProxyUrl
    ? `${corsProxyUrl}${encodeURIComponent(`${baseUrl}/embeddings`)}`
    : `${baseUrl}/embeddings`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: model || 'claude-sonnet-4-20250514',
      input: text,
    }),
  });

  if (!response.ok) {
    throw new Error(`Embedding API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.embedding || [];
}

async function embedWithOpenAI(
  text: string,
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  corsProxyUrl?: string
): Promise<number[]> {
  const url = corsProxyUrl
    ? `${corsProxyUrl}${encodeURIComponent(`${baseUrl}/embeddings`)}`
    : `${baseUrl}/embeddings`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || 'text-embedding-ada-002',
      input: text,
    }),
  });

  if (!response.ok) {
    throw new Error(`Embedding API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.data?.[0]?.embedding || [];
}

/**
 * 计算两个向量的余弦相似度
 * 值域 [-1, 1]
 *   - 越接近 1：语义越相似
 *   - 越接近 -1：语义越相反
 *   - 越接近 0：语义越无关
 *
 * @param a 向量 A
 * @param b 向量 B
 * @returns 余弦相似度分数
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
