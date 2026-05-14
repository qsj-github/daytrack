/**
 * RAG（检索增强生成）核心引擎
 *
 * 工作流：embedQuery → 向量+BM25混合检索 → RRF融合 → 拼接Prompt → AI生成回答
 */

import { db } from '../lib/db';
import { getEmbedding, cosineSimilarity, embedBatchWithSiliconFlow } from './embeddings';
import { type AppSettings, type EmbeddingCache, type RagSource, type RagMessage, type PracticeQuestion } from '../types';
import { isAnthropicFormat, getBaseUrl } from './ai';
import { buildIndex, searchBm25, rrfFusion, type Bm25Index } from './bm25';
import { KNOWLEDGE_SUBJECTS } from '../data/knowledge/subjectsConfig';
import { TEXTBOOK_SUBJECTS } from '../data/questions/subjectsConfig';
import { applyProfileBoost, trackBehavior } from './userBehavior';

let bm25Index: Bm25Index | null = null;

/** 将文本按段落切片，每片约 200-500 字 */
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

/** 将知识库种子内容切片后嵌入为独立向量 */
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
 * 幂等操作，同一文档重复调用会覆盖更新
 */
export async function embedDocument(
  sourceType: EmbeddingCache['sourceType'],
  sourceId: string,
  title: string,
  content: string,
  settings: AppSettings
): Promise<void> {
  const id = `${sourceType}:${sourceId}`;
  const summary = content.slice(0, 2000);
  const embedding = await getEmbedding(summary, settings);
  const now = Date.now();
  await db.embeddingCache.put({ id, sourceType, sourceId, title, content: summary, embedding, createdAt: now, updatedAt: now });
}

/** 重建 BM25 关键词索引 */
export async function rebuildBm25Index(): Promise<void> {
  const allCached = await db.embeddingCache.toArray();
  bm25Index = buildIndex(allCached.map((entry) => ({ id: entry.id, content: entry.content })));
}

/**
 * 混合检索：向量 + BM25 + RRF 融合
 * 兼顾语义理解和关键词精确匹配
 */
export async function retrieveContext(
  query: string,
  settings: AppSettings,
  topK: number = 3
): Promise<RagSource[]> {
  const allCached = await db.embeddingCache.toArray();
  if (allCached.length === 0) return [];

  // 1. 向量检索
  const queryEmbedding = await getEmbedding(query, settings);
  const vectorResults = allCached
    .map((entry) => ({ id: entry.id, score: cosineSimilarity(queryEmbedding, entry.embedding) }))
    .filter((item) => item.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK + 2);

  // 2. BM25 关键词检索（懒构建）
  if (!bm25Index || bm25Index.totalDocs !== allCached.length) {
    bm25Index = buildIndex(allCached.map((entry) => ({ id: entry.id, content: entry.content })));
  }
  const keywordResults = searchBm25(query, bm25Index, topK + 2);

  // 3. RRF 融合排序
  const fused = rrfFusion([vectorResults, keywordResults], 60, topK);
  const cacheMap = new Map(allCached.map((e) => [e.id, e]));

  trackBehavior({ itemId: query, action: 'search' });

  return fused.map((item) => {
    const entry = cacheMap.get(item.id)!;
    const boostedScore = applyProfileBoost(item.id, item.score, {
      subject: entry.title,
    });
    return {
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
      title: entry.title,
      relevance: boostedScore,
      excerpt: entry.content.slice(0, 300),
    };
  });
}

/**
 * RAG 增强问答
 * 检索相关上下文 → 拼接 Prompt → 调 AI 生成回答
 */
export async function ragChat(
  messages: RagMessage[],
  settings: AppSettings
): Promise<{ content: string; sources: RagSource[] }> {
  const baseUrl = getBaseUrl(settings);
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const query = lastUserMsg?.content || '';
  const sources = query ? await retrieveContext(query, settings) : [];
  const systemPrompt = buildRagSystemPrompt(sources);

  const { content } = isAnthropicFormat(settings)
    ? await chatWithClaude(messages, systemPrompt, settings, baseUrl, settings.corsProxyUrl)
    : await chatWithOpenAI(messages, systemPrompt, settings, baseUrl, settings.corsProxyUrl);

  return { content, sources };
}

function buildRagSystemPrompt(sources: RagSource[]): string {
  if (sources.length === 0) {
    return `你是一个考研学习助手，帮助用户解答计算机和电子类课程的问题。
如果用户的问题不在你的知识范围内，请诚实告知用户。
回答应简洁明了，适当使用示例帮助理解。`;
  }

  const contextStr = sources
    .map((s, i) => `[${i + 1}] 标题：${s.title}\n相关度：${(s.relevance * 100).toFixed(1)}%\n内容摘要：${s.excerpt}`)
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
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    }),
  });

  if (!response.ok) throw new Error(`AI 请求失败: ${response.status}`);

  const data = await response.json();
  return { content: data.content?.[0]?.text || '', sources: [] };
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
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!response.ok) throw new Error(`AI 请求失败: ${response.status}`);

  const data = await response.json();
  return { content: data.choices?.[0]?.message?.content || '', sources: [] };
}

// ==================== 知识库预索引 + 智能答疑 ====================

let isIndexing = false;
let indexingProgress = 0;

export function getIndexingProgress(): { isIndexing: boolean; progress: number } {
  return { isIndexing, progress: indexingProgress };
}

/**
 * 预索引知识库：将所有教材知识点 + 题库内容嵌入 IndexedDB
 * 使用 SiliconFlow BGE-M3 API 批量编码，首次使用时自动触发
 */
export async function indexKnowledgeBase(
  siliconFlowApiKey: string,
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  if (isIndexing) return;
  isIndexing = true;
  indexingProgress = 0;

  try {
    const toEmbed: { id: string; title: string; content: string; sourceType: 'knowledge' | 'question'; extra: Record<string, string> }[] = [];

    // 收集教材知识点
    for (const subject of KNOWLEDGE_SUBJECTS) {
      try {
        const module = await subject.file();
        const textbook = module.default as unknown as {
          id: string; subject: string; title: string; author: string;
          chapters: Array<{
            id: string; title: string;
            sections: Array<{
              id: string; title: string;
              points: Array<{
                id: string; title: string; importance: string;
                content: Array<{ type: string; content: string; level?: number; variant?: string }>;
              }>;
            }>;
          }>;
        };

        for (const chapter of textbook.chapters || []) {
          for (const section of chapter.sections || []) {
            for (const point of section.points || []) {
              const text = renderKnowledgeContent(point.content || []);
              if (!text.trim()) continue;

              const chunkId = `knowledge:${point.id}`;
              const existing = await db.embeddingCache.get(chunkId);
              if (existing) continue;

              toEmbed.push({
                id: chunkId,
                title: `${chapter.title} - ${point.title}`,
                content: text,
                sourceType: 'knowledge',
                extra: {
                  subject: textbook.subject,
                  chapter: chapter.title,
                  importance: point.importance || 'supplementary',
                },
              });
            }
          }
        }
      } catch (err) {
        console.warn(`加载教材 ${subject.name} 失败:`, err);
      }
    }

    // 收集练习题目
    for (const subject of TEXTBOOK_SUBJECTS) {
      try {
        const module = await subject.file();
        const questions = module.default as unknown as PracticeQuestion[];

        for (const q of questions) {
          const chunkId = `question:${q.id}`;
          const existing = await db.embeddingCache.get(chunkId);
          if (existing) continue;

          const optionsText = q.options ? q.options.join('\n') : '';
          const text = `【题目】${q.question}\n${optionsText}\n【答案】${q.answer}\n【解析】${q.explanation || ''}`;

          toEmbed.push({
            id: chunkId,
            title: `${q.chapter || ''} ${q.question.slice(0, 40)}`,
            content: text,
            sourceType: 'knowledge',
            extra: {
              subject: q.subject,
              chapter: q.chapter || '',
              difficulty: q.difficulty,
            },
          });
        }
      } catch (err) {
        console.warn(`加载题库 ${subject.name} 失败:`, err);
      }
    }

    // 批量 Embedding + 写入
    const total = toEmbed.length;
    if (total === 0) {
      isIndexing = false;
      return;
    }

    const BATCH = 32;
    for (let i = 0; i < total; i += BATCH) {
      const batch = toEmbed.slice(i, i + BATCH);
      const texts = batch.map((item) => item.content);
      const embeddings = await embedBatchWithSiliconFlow(texts, siliconFlowApiKey);

      const now = Date.now();
      const records: EmbeddingCache[] = batch.map((item, j) => ({
        id: item.id,
        sourceType: item.sourceType,
        sourceId: item.id,
        title: item.title,
        content: item.content.slice(0, 2000),
        embedding: embeddings[j],
        createdAt: now,
        updatedAt: now,
      }));

      await db.embeddingCache.bulkPut(records);
      indexingProgress = Math.min(i + BATCH, total);
      onProgress?.(indexingProgress, total);
    }

    await rebuildBm25Index();
  } finally {
    isIndexing = false;
    indexingProgress = 0;
  }
}

/** 将 KnowledgePointBlock 数组渲染为纯文本 */
function renderKnowledgeContent(blocks: Array<{ type: string; content: string; level?: number; variant?: string; language?: string }>): string {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') {
      parts.push(`${'#'.repeat(Math.min(block.level || 1, 6))} ${block.content}`);
    } else if (block.type === 'list') {
      const items = block.content.match(/<li>(.*?)<\/li>/g) || [];
      for (const item of items) {
        parts.push(`- ${item.replace(/<[^>]+>/g, '')}`);
      }
    } else if (block.type === 'code') {
      parts.push(`\`\`\`${block.language || ''}\n${block.content}\n\`\`\``);
    } else if (block.type === 'callout') {
      const prefix = { tip: '💡', warning: '⚠️', info: '📌' }[block.variant || 'info'] || '📌';
      parts.push(`${prefix} ${block.content}`);
    } else {
      parts.push(block.content.replace(/<[^>]+>/g, ''));
    }
  }
  return parts.join('\n\n');
}

/** 获取知识库统计信息 */
export async function getKnowledgeBaseStats(): Promise<{ total: number; knowledge: number; question: number }> {
  const all = await db.embeddingCache.toArray();
  const knowledge = all.filter((e) => e.id.startsWith('knowledge:') && !e.id.includes('seed')).length;
  const question = all.filter((e) => e.id.startsWith('question:')).length;
  return { total: all.length, knowledge, question };
}

/**
 * 针对当前题目的智能答疑（纯前端方案）
 *
 * 流程：自动索引知识库 → 混合检索 → 构建 Prompt → DeepSeek 生成回答
 */
export async function askWithQuestion(
  question: string,
  currentQuestion: {
    id: string;
    question: string;
    options?: string[];
    answer: string;
    explanation?: string;
    subject: string;
    chapter?: string;
    difficulty?: string;
  },
  history: { role: string; content: string }[],
  apiKeys: { siliconFlow: string; deepseek: string },
  onProgress?: (current: number, total: number) => void,
): Promise<{ answer: string; sources: RagSource[] }> {
  const allCached = await db.embeddingCache.toArray();
  if (allCached.length === 0 && apiKeys.siliconFlow) {
    await indexKnowledgeBase(apiKeys.siliconFlow, onProgress);
  }

  const enhancedQuery = `${currentQuestion.question} ${question}`;
  const mockSettings: AppSettings = {
    id: 'main',
    aiProvider: 'custom',
    aiApiKey: apiKeys.siliconFlow,
    aiCustomBaseUrl: 'https://api.siliconflow.cn',
  };

  const sources = await retrieveContext(enhancedQuery, mockSettings, 5);
  const prompt = buildTutorSystemPrompt(currentQuestion, sources);
  const answer = await callDeepSeek(prompt, question, history, apiKeys.deepseek);

  return { answer, sources };
}

function buildTutorSystemPrompt(
  q: { question: string; options?: string[]; answer: string; explanation?: string; difficulty?: string },
  sources: RagSource[],
): string {
  const DIFF_MAP: Record<string, string> = { easy: '简单', medium: '中等', hard: '困难' };

  let optionsText = '';
  if (q.options) {
    optionsText = q.options.map((o) => `  ${o}`).join('\n');
  }

  const questionCtx = `## 当前题目
**难度**: ${DIFF_MAP[q.difficulty || 'medium'] || q.difficulty || '中等'}
**题目**: ${q.question}
${q.options ? `**选项**:\n${optionsText}` : ''}
**正确答案**: ${q.answer}
**解析**: ${q.explanation || '暂无'}`;

  let contextStr = '';
  if (sources.length > 0) {
    contextStr = sources
      .map((s, i) => `[${i + 1}] ${s.title}\n    相关度: ${(s.relevance * 100).toFixed(1)}%\n    ${s.excerpt}`)
      .join('\n\n');
  } else {
    contextStr = '（未找到直接相关的教材知识，请结合你的知识回答）';
  }

  return `你是一位专注于 408 计算机考研的资深辅导老师，教龄 10 年。

## 回答要求
1. **考点定位**: 分析这道题对应的章节和考点，评估考研考查频率
2. **详细解析**: 分步骤讲解，用通俗语言让零基础也能听懂
3. **知识串联**: 关联相关知识点，画出知识网络
4. **避坑指南**: 指出常见易混点和学生常犯错误
5. **变式练习**: 给 1-2 道类似的题目（带答案）供巩固
6. **格式清晰**: 用加粗、列表等增强可读性

## 参考资料（从教材和题库检索）

${contextStr}

${questionCtx}`;
}

async function callDeepSeek(
  systemPrompt: string,
  userQuestion: string,
  history: { role: string; content: string }[],
  apiKey: string,
): Promise<string> {
  if (!apiKey) {
    return '❌ 未配置 DeepSeek API Key。请在设置中填入 DeepSeek API Key。\n\n获取地址: https://platform.deepseek.com/api_keys';
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userQuestion },
  ];

  try {
    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages,
        max_tokens: 4096,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`DeepSeek API 错误 (${response.status}): ${errText}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Failed to fetch')) {
      return '❌ 网络请求失败，请检查网络连接。';
    }
    return `❌ AI 调用失败: ${err instanceof Error ? err.message : '未知错误'}`;
  }
}
