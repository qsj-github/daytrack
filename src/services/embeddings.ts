/**
 * 向量嵌入服务（三层策略）
 *
 * 1. SiliconFlow BGE-M3 API → 免费 2000次/天，效果最好
 * 2. 本地 E5-small-v2  → 完全离线，需要下载模型
 * 3. 简化向量          → 无 Embedding 时的降级方案
 */

import { type AppSettings } from '../types';

const SILICONFLOW_URL = 'https://api.siliconflow.cn/v1/embeddings';
const SIMPLIFIED_DIM = 64;
const SIMPLIFIED_MAX_CHARS = 500;

/**
 * 计算余弦相似度
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 简化嵌入降级方案：在没有 Embedding API 时也能进行基本检索
 */
function simplifiedEmbedding(text: string): number[] {
  const vec = new Array(SIMPLIFIED_DIM).fill(0);
  const normalized = text.toLowerCase().trim().slice(0, SIMPLIFIED_MAX_CHARS);
  const chars = [...normalized];
  if (chars.length === 0) return vec;

  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].charCodeAt(0);
    vec[code % SIMPLIFIED_DIM] += 1;
    vec[(code * 7 + 13) % SIMPLIFIED_DIM] += 0.5;
    if (i > 0) {
      const pairHash = (chars[i - 1].charCodeAt(0) * 31 + code) % SIMPLIFIED_DIM;
      vec[pairHash] += 0.3;
    }
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  if (norm > 0) {
    const sqrtNorm = Math.sqrt(norm);
    for (let i = 0; i < SIMPLIFIED_DIM; i++) vec[i] /= sqrtNorm;
  }

  return vec;
}

/**
 * SiliconFlow BGE-M3 Embedding API
 */
export async function embedWithSiliconFlow(text: string, apiKey: string): Promise<number[]> {
  const response = await fetch(SILICONFLOW_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'BAAI/bge-m3',
      input: text,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`SiliconFlow Embedding API 错误 (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data.data?.[0]?.embedding || [];
}

/**
 * SiliconFlow 批量 Embedding
 */
export async function embedBatchWithSiliconFlow(texts: string[], apiKey: string): Promise<number[][]> {
  const response = await fetch(SILICONFLOW_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'BAAI/bge-m3',
      input: texts,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`SiliconFlow Batch Embedding API 错误 (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const embeddings = data.data as Array<{ index: number; embedding: number[] }>;
  embeddings.sort((a, b) => a.index - b.index);
  return embeddings.map((item) => item.embedding);
}

/**
 * 统一嵌入入口
 * 优先级：SiliconFlow API → 本地 E5-small-v2 → 简化向量
 */
export async function getEmbedding(text: string, settings?: Partial<AppSettings>): Promise<number[]> {
  const siliconFlowKey = settings?.siliconFlowApiKey;
  const corsProxy = settings?.corsProxyUrl;
  const useCorsProxy = !!corsProxy;
  const embeddingUrl = settings?.embeddingApiUrl;

  if (siliconFlowKey) {
    try {
      return await embedWithSiliconFlow(text, siliconFlowKey);
    } catch (error) {
      console.warn('SiliconFlow embedding 调用失败，尝试本地模型:', error);
    }
  }

  if (embeddingUrl) {
    try {
      const targetUrl = `${embeddingUrl}/embeddings`;
      const finalUrl = useCorsProxy
        ? `${corsProxy}${encodeURIComponent(targetUrl)}`
        : targetUrl;

      const response = await fetch(finalUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(settings?.embeddingApiKey ? { Authorization: `Bearer ${settings.embeddingApiKey}` } : {}),
        },
        body: JSON.stringify({
          model: settings?.embeddingModel || 'Xenova/e5-small-v2',
          input: text,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const vec = data.data?.[0]?.embedding;
        if (Array.isArray(vec) && vec.length > 0) return vec;
      }
    } catch (error) {
      console.warn('Embedding API 调用失败，尝试本地模型:', error);
    }
  }

  return simplifiedEmbedding(text);
}
