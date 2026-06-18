import { ragCache } from './ragCache';
import type {
  RAGDocument,
  RAGSearchResult,
  RAGSearchOptions,
  RAGContext,
  RAGConfig,
} from './types';

const DEFAULT_CONFIG: RAGConfig = {
  baseUrl: import.meta.env.VITE_RAG_API_URL || 'http://localhost:8000',
  cacheEnabled: true,
  cacheTTL: 5 * 60 * 1000,
  maxRetries: 2,
  timeout: 30000,
};

function getAuthToken(): string | null {
  try {
    const stored = localStorage.getItem('daytrack-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.state?.token || null;
    }
  } catch {
    // ignore
  }
  return null;
}

function buildCacheKey(query: string, options?: RAGSearchOptions): string {
  return `rag:${query}:${JSON.stringify(options ?? {})}`;
}

class RAGService {
  private config: RAGConfig;
  private abortController: AbortController | null = null;

  constructor(config: Partial<RAGConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  private async fetchWithTimeout<T>(
    url: string,
    init: RequestInit,
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string>),
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers,
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`RAG API error ${res.status}: ${body}`);
      }

      return (await res.json()) as T;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < this.config.maxRetries) {
          const backoff = Math.min(1000 * Math.pow(2, attempt), 10000);
          await new Promise((r) => setTimeout(r, backoff));
        }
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
        }),
        this.search(query, {
          collection: 'textbook',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }),
        this.search(query, {
          collection: 'questions',
          topK: 3,
          filter,
          useCache: this.config.cacheEnabled,
        }),
      ]);

    const knowledge = knowledgeResults.map((r) => r.text);
    const textbook = textbookResults.map((r) => r.text);
    const questions = questionResults.map((r) => r.text);

    const allParts = [...knowledge, ...textbook, ...questions];
    const combined = allParts.join('\n\n---\n\n');

    return { knowledge, textbook, questions, combined };
  }

  abort(): void {
    this.abortController?.abort();
    this.abortController = null;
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
