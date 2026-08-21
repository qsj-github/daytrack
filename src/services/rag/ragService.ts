import { ragCache } from './ragCache';
import { mapWithRAG } from '@/services/ragKnowledgeMapper';
import type { PracticeQuestion } from '@/types';
import type {
  RAGDocument,
  RAGSearchResult,
  RAGSearchOptions,
  RAGContext,
  RAGConfig,
} from './types';

const DEFAULT_CONFIG: RAGConfig = {
  baseUrl: import.meta.env.VITE_API_URL || (import.meta.env.PROD
    ? (() => { throw new Error('[DayTrack] VITE_API_URL 未配置，生产环境必须设置此变量'); })()
    : 'http://localhost:3001'),
  cacheEnabled: true,
  cacheTTL: 5 * 60 * 1000,
  maxRetries: 2,
  timeout: 30000,
};

const MAX_QUERY_LENGTH = 2000;

function stableStringify(obj: unknown): string {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(stableStringify).join(',')}]`;
  const sorted = Object.keys(obj as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify((obj as Record<string, unknown>)[k])}`);
  return `{${sorted.join(',')}}`;
}

function buildCacheKey(query: string, options?: RAGSearchOptions): string {
  return `rag:${query}:${stableStringify(options ?? {})}`;
}

function validateQuery(query: string): void {
  if (!query || query.length > MAX_QUERY_LENGTH) {
    throw new Error(`Query must be 1-${MAX_QUERY_LENGTH} characters`);
  }
}

class RAGService {
  private config: RAGConfig;
  private activeControllers = new Set<AbortController>();

  constructor(config: Partial<RAGConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  private async fetchWithTimeout<T>(
    url: string,
    init: RequestInit,
  ): Promise<T> {
    const controller = new AbortController();
    this.activeControllers.add(controller);
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string>),
      };
      // 通过主后端 JWT 认证，不需要 RAG API Key
      const token = typeof localStorage !== 'undefined' ? (() => {
        try {
          const stored = localStorage.getItem('daytrack-auth');
          return stored ? JSON.parse(stored).state?.token : null;
        } catch { return null; }
      })() : null;
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers,
      });

      if (!res.ok) {
        throw new Error(`RAG API error: ${res.status}`);
      }

      return (await res.json()) as T;
    } finally {
      clearTimeout(timeoutId);
      this.activeControllers.delete(controller);
    }
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        const msg = lastError.message;
        // 与 fetchWithTimeout 抛出的 "RAG API error: {status}" 格式严格对齐（注意冒号）：
        // 4xx（429 配额超限、401 未授权等）不应重试，否则用户白等退避时间、后端多收无效请求
        const isClientError = /RAG API error: 4\d\d/.test(msg);
        if (isClientError || attempt >= this.config.maxRetries) {
          throw lastError;
        }
        const backoff = Math.min(1000 * Math.pow(2, attempt), 10000);
        await new Promise((r) => setTimeout(r, backoff));
      }
    }

    throw lastError;
  }

  async search(
    query: string,
    options?: RAGSearchOptions,
  ): Promise<RAGSearchResult[]> {
    if (!query.trim()) {
      return [];
    }

    validateQuery(query);

    const useCache = options?.useCache ?? this.config.cacheEnabled;
    const cacheKey = buildCacheKey(query, options);

    if (useCache) {
      const cached = await ragCache.get<RAGSearchResult[]>(cacheKey);
      if (cached) return cached;
    }

    const results = await this.withRetry(async () => {
      return this.fetchWithTimeout<RAGSearchResult[]>(
        `${this.config.baseUrl}/api/rag/search`,
        {
          method: 'POST',
          body: JSON.stringify({
            query,
            collection: options?.collection,
            topK: options?.topK ?? 5,
            filter: options?.filter,
          }),
        },
      );
    });

    if (useCache) {
      await ragCache.set(cacheKey, results, this.config.cacheTTL);
    }

    return results;
  }

  async batchSearch(
    queries: string[],
    options?: RAGSearchOptions,
  ): Promise<RAGSearchResult[][]> {
    if (queries.length === 0) return [];

    return this.withRetry(async () => {
      return this.fetchWithTimeout<RAGSearchResult[][]>(
        `${this.config.baseUrl}/api/rag/batch-search`,
        {
          method: 'POST',
          body: JSON.stringify({
            queries,
            collection: options?.collection,
            topK: options?.topK ?? 5,
            filter: options?.filter,
          }),
        },
      );
    });
  }

  async addDocuments(
    collection: string,
    documents: RAGDocument[],
  ): Promise<boolean> {
    if (documents.length === 0) return true;

    return this.withRetry(async () => {
      return this.fetchWithTimeout<boolean>(
        `${this.config.baseUrl}/api/rag/documents`,
        {
          method: 'POST',
          body: JSON.stringify({ collection, documents }),
        },
      );
    });
  }

  async retrieveContext(
    query: string,
    subject?: string,
  ): Promise<RAGContext> {
    if (!query.trim()) {
      return { knowledge: [], textbook: [], questions: [], combined: '' };
    }

    const filter = subject ? { subject } : undefined;

    const [knowledgeResults, textbookResults, questionResults] =
      await Promise.all([
        this.search(query, {
          collection: 'knowledge',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
        this.search(query, {
          collection: 'textbook',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
        this.search(query, {
          collection: 'questions',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
      ]);

    const knowledge = knowledgeResults.map((r) => r.text);
    const textbook = textbookResults.map((r) => r.text);
    const questions = questionResults.map((r) => r.text);

    const allParts = [...knowledge, ...textbook, ...questions];
    const combined = allParts.join('\n\n---\n\n');

    return { knowledge, textbook, questions, combined };
  }

  async getKnowledgeContext(
    nodeId: string,
    subject?: string,
  ): Promise<RAGContext> {
    if (!nodeId.trim()) {
      return { knowledge: [], textbook: [], questions: [], combined: '' };
    }

    const filter: Record<string, unknown> = { nodeId };
    if (subject) {
      filter.subject = subject;
    }

    const [knowledgeResults, textbookResults] = await Promise.all([
      this.search(nodeId, {
        collection: 'knowledge',
        topK: 3,
        filter,
        useCache: this.config.cacheEnabled,
      }).catch(() => []),
      this.search(nodeId, {
        collection: 'textbook',
        topK: 3,
        filter,
        useCache: this.config.cacheEnabled,
      }).catch(() => []),
    ]);

    const knowledge = knowledgeResults.map((r) => r.text);
    const textbook = textbookResults.map((r) => r.text);

    const allParts = [...knowledge, ...textbook];
    const combined = allParts.join('\n\n---\n\n');

    return { knowledge, textbook, questions: [], combined };
  }

  async getWrongQuestionContext(
    question: PracticeQuestion,
  ): Promise<RAGContext & { knowledgePoints: string[] }> {
    const knowledgePoints: string[] = [];

    try {
      const mapping = await mapWithRAG(question, this);
      for (const kp of mapping.knowledgePoints) {
        knowledgePoints.push(kp.nodeId);
      }
    } catch {
      // mapping failure is non-fatal
    }

    const query = question.question;
    if (!query?.trim()) {
      return { knowledge: [], textbook: [], questions: [], combined: '', knowledgePoints };
    }

    const filter = question.subject ? { subject: question.subject } : undefined;

    const [knowledgeResults, textbookResults, questionResults] =
      await Promise.all([
        this.search(query, {
          collection: 'knowledge',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
        this.search(query, {
          collection: 'textbook',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
        this.search(query, {
          collection: 'questions',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }).catch(() => []),
      ]);

    const knowledge = knowledgeResults.map((r) => r.text);
    const textbook = textbookResults.map((r) => r.text);
    const questions = questionResults.map((r) => r.text);

    const allParts = [...knowledge, ...textbook, ...questions];
    const combined = allParts.join('\n\n---\n\n');

    return { knowledge, textbook, questions, combined, knowledgePoints };
  }

  abort(): void {
    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();
  }

  updateConfig(config: Partial<RAGConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getConfig(): RAGConfig {
    return { ...this.config };
  }
}

export const ragService = new RAGService();
export { RAGService };
