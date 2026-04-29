/**
 * RAG（检索增强生成）核心引擎
 *
 * 核心工作流：
 *
 *   用户提问
 *      │
 *      ▼
 *   ┌─────────────────────────────┐
 *   │  embedQuery(query)          │  ← 将问题向量化
 *   │  → 1536 维向量              │
 *   └──────────┬──────────────────┘
 *              │
 *              ▼
 *   ┌─────────────────────────────┐
 *   │  余弦相似度匹配              │  ← 对比所有缓存的向量
 *   │  取 Top-3（> 0.3 阈值）     │
 *   └──────────┬──────────────────┘
 *              │
 *              ▼
 *   ┌─────────────────────────────┐
 *   │  拼接系统提示词              │  ← 将匹配结果注入 Prompt
 *   │  调 AI Chat API 生成回答    │
 *   └──────────┬──────────────────┘
 *              │
 *              ▼
 *   ┌─────────────────────────────┐
 *   │  返回 { content, sources }  │  ← 回答 + 引用来源
 *   └─────────────────────────────┘
 *
 * 对外暴露 3 个核心函数：
 *   embedDocument()   — 嵌入并缓存文档
 *   retrieveContext() — 检索 Top-K 相关片段
 *   ragChat()         — 完整 RAG 问答
 */

import { db } from '../lib/db';
import { getEmbedding, cosineSimilarity } from './embeddings';
import { type AppSettings, type EmbeddingCache, type RagSource, type RagMessage } from '../types';
import { isAnthropicFormat, getBaseUrl } from './ai';

/**
 * 将文本按段落切片
 * 每个切片约 200-500 字，以段落（\n）为单位切割
 */
export function chunkText(text: string): string[] {
  const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
  const chunks: string[] = [];
  let current = '';

  for (const p of paragraphs) {
    if (current.length + p.length > 500 && current.length > 0) {
      chunks.push(current.trim());
      current = p;
    } else {
      current += (current ? '\n\n' : '') + p;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length > 0 ? chunks : [text.slice(0, 500)];
}

/**
 * 将知识库种子内容的每个切片嵌入为独立向量
 * 每条 seed content 按段落切片 → 逐片嵌入 → 存入 embeddingCache
 */
export async function embedAllSeedEntries(settings: AppSettings): Promise<void> {
  const { db } = await import('../lib/db');
  const seeds = await db.knowledgeEntries.toArray();

  for (const seed of seeds) {
    const chunks = chunkText(seed.content);
    for (let i = 0; i < chunks.length; i++) {
      const cacheId = `knowledge:${seed.id}:chunk-${i}`;
      const existing = await db.embeddingCache.get(cacheId);
      if (existing) continue;

      const embedding = await getEmbedding(chunks[i], settings);
      const now = Date.now();
      await db.embeddingCache.put({
        id: cacheId,
        sourceType: 'knowledge',
        sourceId: seed.id,
        title: `${seed.title} (片段 ${i + 1})`,
        content: chunks[i],
        embedding,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
}

/**
 * 将文档生成向量嵌入并存入 Dexie 缓存
 * 幂等操作：同一文档重复调用会覆盖更新
 *
 * @param sourceType 来源类型
 * @param sourceId 来源文档 ID
 * @param title 文档标题
 * @param content 文档正文内容
 * @param settings 用户设置
 */
export async function embedDocument(
  sourceType: EmbeddingCache['sourceType'],
  sourceId: string,
  title: string,
  content: string,
  settings: AppSettings
): Promise<void> {
  const id = `${sourceType}:${sourceId}`;

  // 只取前 2000 字作为摘要嵌入，节省 API 额度
  const summary = content.slice(0, 2000);

  // 调 API 生成向量
  const embedding = await getEmbedding(summary, settings);

  const now = Date.now();
  await db.embeddingCache.put({
    id,
    sourceType,
    sourceId,
    title,
    content: summary,
    embedding,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * 检索与用户查询最相关的 Top-K 知识片段
 *
 * 流程：
 * 1. 向量化用户问题
 * 2. 遍历所有缓存的向量，计算余弦相似度
 * 3. 过滤掉相似度 < 0.3 的噪声
 * 4. 按相似度降序排列，取 Top-K
 *
 * @param query 用户查询文本
 * @param settings 用户设置
 * @param topK 返回条数（默认 3）
 */
export async function retrieveContext(
  query: string,
  settings: AppSettings,
  topK: number = 3
): Promise<RagSource[]> {
  // 向量化用户问题
  const queryEmbedding = await getEmbedding(query, settings);
       
  // 读取所有缓存的向量
  const allCached = await db.embeddingCache.toArray();

  if (allCached.length === 0) {
    return [];
  }

  // 逐条计算余弦相似度
  const scored = allCached
    .map((entry) => ({
      entry,
      score: cosineSimilarity(queryEmbedding, entry.embedding),
    }))
    .filter((item) => item.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map((item) => ({
    sourceType: item.entry.sourceType,
    sourceId: item.entry.sourceId,
    title: item.entry.title,
    relevance: item.score,
    excerpt: item.entry.content.slice(0, 300),
  }));
}

/**
 * RAG 增强问答
 *
 * 流程：
 * 1. 取对话中最后一条用户消息作为检索查询
 * 2. 调 retrieveContext 查找相关上下文
 * 3. 拼接 System Prompt + 相关上下文 + 对话历史
 * 4. 调 AI Chat API 生成回答
 *
 * @param messages 当前对话历史
 * @param settings 用户设置
 * @returns AI 回答内容 + 引用来源列表
 */
export async function ragChat(
  messages: RagMessage[],
  settings: AppSettings
): Promise<{ content: string; sources: RagSource[] }> {
  const baseUrl = getBaseUrl(settings);
  const corsProxyUrl = settings.corsProxyUrl;

  // 取最后一条用户消息作为检索查询
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const query = lastUserMsg?.content || '';

  // 检索相关上下文
  const sources = query ? await retrieveContext(query, settings) : [];

  // 拼接系统提示词（将检索到的上下文注入）
  const systemPrompt = buildRagSystemPrompt(sources);

  if (isAnthropicFormat(settings)) {
    return chatWithClaude(messages, systemPrompt, settings, baseUrl, corsProxyUrl);
  } else {
    return chatWithOpenAI(messages, systemPrompt, settings, baseUrl, corsProxyUrl);
  }
}

/**
 * 构建 RAG System Prompt
 * 将检索到的 Top-K 片段拼接为上下文提示词
 */
function buildRagSystemPrompt(sources: RagSource[]): string {
  if (sources.length === 0) {
    return `你是一个考研学习助手，帮助用户解答计算机和电子类课程的问题。
如果用户的问题不在你的知识范围内，请诚实告知用户。
回答应简洁明了，适当使用示例帮助理解。`;
  }

  const contextStr = sources
    .map(
      (s, i) =>
        `[${i + 1}] 标题：${s.title}\n` +
        `相关度：${(s.relevance * 100).toFixed(1)}%\n` +
        `内容摘要：${s.excerpt}`
    )
    .join('\n\n---\n\n');

  return `你是一个考研学习助手。以下是用户当前学习资料中的相关内容，请优先基于这些内容回答用户的问题。

如果内容不足以回答，可以结合你自己的知识进行补充，但请明确标注：
- 📖 来自参考资料的部分
- 💡 来自你自身知识的补充

参考内容：
${contextStr}

要求：
1. 回答应结构清晰，使用中文
2. 适当使用列表、加粗等格式增强可读性
3. 如有相关公式或代码，用代码块包裹`;
}

async function chatWithClaude(
  messages: RagMessage[],
  systemPrompt: string,
  settings: AppSettings,
  baseUrl: string,
  corsProxyUrl?: string
): Promise<{ content: string; sources: RagSource[] }> {
  const url = corsProxyUrl
    ? `${corsProxyUrl}${encodeURIComponent(`${baseUrl}/messages`)}`
    : `${baseUrl}/messages`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.aiApiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      system: systemPrompt,
      model: settings.aiModel || 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 请求失败: ${response.status}`);
  }

  const data = await response.json();
  const content = data.content?.[0]?.text || '';

  return { content, sources: [] };
}

async function chatWithOpenAI(
  messages: RagMessage[],
  systemPrompt: string,
  settings: AppSettings,
  baseUrl: string,
  corsProxyUrl?: string
): Promise<{ content: string; sources: RagSource[] }> {
  const url = corsProxyUrl
    ? `${corsProxyUrl}${encodeURIComponent(`${baseUrl}/chat/completions`)}`
    : `${baseUrl}/chat/completions`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${settings.aiApiKey}`,
    },
    body: JSON.stringify({
      model: settings.aiModel || 'gpt-4o',
      max_tokens: 2048,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 请求失败: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';

  return { content, sources: [] };
}
