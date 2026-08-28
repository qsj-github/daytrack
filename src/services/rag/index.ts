export type {
  RAGDocument,
  RAGDocumentMetadata,
  RAGSearchResult,
  RAGSearchOptions,
  RAGContext,
  RAGConfig,
  RAGSearchHook,
  RAGContextHook,
} from './types';

export { ragService, RAGService } from './ragService';
export { ragCache, RAGCache } from './ragCache';
export type { CacheEntry, RAGCacheStats } from './ragCache';

import { useState, useCallback, useRef, useEffect } from 'react';
import { ragService } from './ragService';
import { ragCache } from './ragCache';
import type { RAGSearchOptions, RAGSearchResult, RAGContext, RAGSearchHook, RAGContextHook } from './types';

export function useRAGSearch(
  query: string,
  options?: RAGSearchOptions,
): RAGSearchHook {
  const [results, setResults] = useState<RAGSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const search = useCallback(
    async (q: string, opts?: RAGSearchOptions) => {
      abortRef.current?.abort();
      // 使用本地 controller 判断过期请求：abortRef.current 在新请求发起后指向新
      // controller，旧请求完成时若检查 abortRef.current 会误判为"未过期"，
      // 导致旧结果覆盖新结果（竞态）
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const res = await ragService.search(q, opts);
        if (!controller.signal.aborted) {
          setResults(res);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  }, []);

  // 用序列化 key 代替 options 对象本身作为依赖，避免调用方传入内联对象时
  // 每次渲染都触发重新搜索
  const optionsKey = JSON.stringify(options ?? {});
  useEffect(() => {
    if (query.trim()) {
      search(query, options);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, optionsKey, search]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return { results, loading, error, search, abort };
}

export function useRAGContext(
  query: string,
  subject?: string,
): RAGContextHook {
  const [context, setContext] = useState<RAGContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const retrieve = useCallback(
    async (q: string, subj?: string) => {
      abortRef.current?.abort();
      // 同 useRAGSearch：用本地 controller 判断过期请求，避免旧结果覆盖新结果
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const ctx = await ragService.retrieveContext(q, subj);
        if (!controller.signal.aborted) {
          setContext(ctx);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (query.trim()) {
      retrieve(query, subject);
    }
  }, [query, subject, retrieve]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return { context, loading, error, retrieve };
}

export function useRAGCache() {
  const clearExpired = useCallback(async () => {
    return ragCache.clearExpired();
  }, []);

  const getStats = useCallback(async () => {
    return ragCache.getStats();
  }, []);

  return { clearExpired, getStats };
}
