/**
 * RAG React Hook
 * 提供检索和上下文组装的 React 封装
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import { ragService } from '@/services/rag';
import { ragCache } from '@/services/rag/ragCache';
import type { RAGSearchResult, RAGSearchOptions, RAGContext } from '@/services/rag/types';

// ==================== useRAGSearch ====================

interface RAGSearchHookReturn {
  results: RAGSearchResult[];
  isLoading: boolean;
  error: string | null;
  search: (query: string, options?: RAGSearchOptions) => Promise<void>;
  abort: () => void;
}

/**
 * RAG 检索 Hook
 */
export function useRAGSearch(): RAGSearchHookReturn {
  const [results, setResults] = useState<RAGSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const search = useCallback(async (query: string, options?: RAGSearchOptions) => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const searchResults = await ragService.search(query, options);
      if (!abortControllerRef.current?.signal.aborted) {
        setResults(searchResults);
      }
    } catch (err) {
      if (!abortControllerRef.current?.signal.aborted) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        console.error('[useRAGSearch] Search failed:', msg);
      }
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  const abort = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  useEffect(() => {
    return () => { abortControllerRef.current?.abort(); };
  }, []);

  return { results, isLoading, error, search, abort };
}

// ==================== useRAGContext ====================

interface RAGContextHookReturn {
  context: RAGContext | null;
  isLoading: boolean;
  error: string | null;
  retrieve: (query: string, subject?: string) => Promise<void>;
}

/**
 * RAG 上下文组装 Hook
 * 根据查询检索相关文档并组装成上下文字符串
 */
export function useRAGContext(): RAGContextHookReturn {
  const [context, setContext] = useState<RAGContext | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const retrieve = useCallback(async (query: string, subject?: string) => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const ragContext = await ragService.retrieveContext(query, subject);
      if (!abortControllerRef.current?.signal.aborted) {
        setContext(ragContext);
      }
    } catch (err) {
      if (!abortControllerRef.current?.signal.aborted) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        console.error('[useRAGContext] Context assembly failed:', msg);
      }
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  const clear = useCallback(() => {
    setContext(null);
    setError(null);
    abortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    return () => { abortControllerRef.current?.abort(); };
  }, []);

  return { context, isLoading, error, retrieve };
}

// ==================== useRAGCache ====================

/**
 * RAG 缓存管理 Hook
 */
export function useRAGCache() {
  const clearCache = useCallback(async () => {
    await ragCache.clear();
  }, []);

  const clearExpired = useCallback(async () => {
    return await ragCache.clearExpired();
  }, []);

  const getStats = useCallback(async () => {
    return await ragCache.getStats();
  }, []);

  return { clearCache, clearExpired, getStats };
}
