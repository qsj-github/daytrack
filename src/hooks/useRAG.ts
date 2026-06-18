/**
 * RAG React Hook
 * 提供检索和上下文组装的 React 封装
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import { ragService } from '@/services/rag';
import { ragCache } from '@/services/ragCache';
import type {
  RAGSearchResult,
  RAGFilterGroup,
  RAGContextOptions,
  RAGSearchHook,
  RAGContextHook,
} from '@/types/rag';

// ==================== useRAGSearch ====================

/**
 * RAG 检索 Hook
 * 提供相似度检索功能，支持加载状态、错误处理和缓存
 * 
 * @example
 * ```tsx
 * const { results, isLoading, error, search, clear } = useRAGSearch();
 * 
 * await search('什么是量子计算？', {
 *   logic: 'and',
 *   filters: [{ field: 'metadata.category', operator: 'eq', value: 'physics' }]
 * });
 * ```
 */
export function useRAGSearch(): RAGSearchHook {
  const [results, setResults] = useState<RAGSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const search = useCallback(async (query: string, filters?: RAGFilterGroup) => {
    // 取消之前的请求
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const response = await ragService.search(query, filters);
      
      // 检查请求是否被取消
      if (abortControllerRef.current?.signal.aborted) {
        return;
      }

      setResults(response.results);
    } catch (err) {
      if (abortControllerRef.current?.signal.aborted) {
        return;
      }

      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      console.error('[useRAGSearch] Search failed:', error);
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  const clear = useCallback(() => {
    setResults([]);
    setError(null);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  // 组件卸载时取消请求
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return { results, isLoading, error, search, clear };
}

// ==================== useRAGContext ====================

/**
 * RAG 上下文组装 Hook
 * 根据查询检索相关文档并组装成上下文字符串
 * 适用于将检索结果传递给 LLM
 * 
 * @example
 * ```tsx
 * const { context, isLoading, error, assembleContext, clear } = useRAGContext();
 * 
 * await assembleContext('解释机器学习中的过拟合', {
 *   maxTokens: 1500,
 *   includeMetadata: true,
 *   filters: { logic: 'or', filters: [...] }
 * });
 * 
 * // 将 context 传递给 AI 服务
 * ```
 */
export function useRAGContext(): RAGContextHook {
  const [context, setContext] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const assembleContext = useCallback(async (query: string, options?: RAGContextOptions) => {
    // 取消之前的请求
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const assembledContext = await ragService.retrieveContext(query, options);
      
      // 检查请求是否被取消
      if (abortControllerRef.current?.signal.aborted) {
        return;
      }

      setContext(assembledContext);
    } catch (err) {
      if (abortControllerRef.current?.signal.aborted) {
        return;
      }

      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      console.error('[useRAGContext] Context assembly failed:', error);
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  const clear = useCallback(() => {
    setContext('');
    setError(null);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  // 组件卸载时取消请求
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return { context, isLoading, error, assembleContext, clear };
}

// ==================== useRAGCache ====================

/**
 * RAG 缓存管理 Hook
 * 提供缓存操作的 React 封装
 * 
 * @example
 * ```tsx
 * const { clearCache, clearExpired, getStats } = useRAGCache();
 * 
 * const stats = await getStats();
 * console.log(`缓存条目数: ${stats.size}`);
 * ```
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
