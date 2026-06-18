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
      abortRef.current = new AbortController();

      setLoading(true);
      setError(null);

      try {
        const res = await ragService.search(q, opts);
        if (!abortRef.current?.signal.aborted) {
          setResults(res);
        }
      } catch (err) {
        if (!abortRef.current?.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!abortRef.current?.signal.aborted) {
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

  useEffect(() => {
    if (query.trim()) {
      search(query, options);
    }
  }, [query, options, search]);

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
      abortRef.current = new AbortController();

      setLoading(true);
      setError(null);

      try {
        const ctx = await ragService.retrieveContext(q, subj);
        if (!abortRef.current?.signal.aborted) {
          setContext(ctx);
        }
      } catch (err) {
        if (!abortRef.current?.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!abortRef.current?.signal.aborted) {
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
