import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RAGService } from '../ragService';
import { ragCache } from '../ragCache';
import type { RAGSearchResult } from '../types';

vi.mock('../ragCache', () => ({
  ragCache: {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    clear: vi.fn(),
    clearExpired: vi.fn(),
    getStats: vi.fn(),
  },
}));

const mockResults: RAGSearchResult[] = [
  {
    id: 'doc-1',
    score: 0.95,
    text: '二叉树是一种树形数据结构',
    metadata: { source: 'knowledge', subject: '数据结构' },
  },
];

function spyOnFetch(response: unknown, ok = true, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok,
    status,
    json: vi.fn().mockResolvedValue(response),
    text: vi.fn().mockResolvedValue(JSON.stringify(response)),
  } as unknown as Response);
}

describe('RAGService', () => {
  let service: RAGService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RAGService({
      baseUrl: 'http://test:8000',
      cacheEnabled: false,
      maxRetries: 1,
      timeout: 5000,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('search', () => {
    it('should call API and return results', async () => {
      spyOnFetch(mockResults);

      const results = await service.search('二叉树');

      expect(globalThis.fetch).toHaveBeenCalledWith(
        'http://test:8000/api/rag/search',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            query: '二叉树',
            collection: undefined,
            topK: 5,
            filter: undefined,
          }),
        }),
      );
      expect(results).toEqual(mockResults);
    });

    it('should return cached results on cache hit', async () => {
      const cachedService = new RAGService({
        baseUrl: 'http://test:8000',
        cacheEnabled: true,
        maxRetries: 0,
        timeout: 5000,
      });

      vi.mocked(ragCache.get).mockResolvedValue(mockResults);
      const fetchSpy = spyOnFetch(mockResults);

      const results = await cachedService.search('二叉树');

      expect(ragCache.get).toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(results).toEqual(mockResults);
    });

    it('should retry on failure', async () => {
      let callCount = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          throw new Error('Network error');
        }
        return {
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue(mockResults),
          text: vi.fn().mockResolvedValue(''),
        } as unknown as Response;
      });

      const results = await service.search('二叉树');

      expect(callCount).toBe(2);
      expect(results).toEqual(mockResults);
    });

    it('should throw after all retries exhausted', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));

      await expect(service.search('二叉树')).rejects.toThrow('Network error');
    });

    it('should return empty array for empty query', async () => {
      const fetchSpy = spyOnFetch([]);
      const results = await service.search('');

      expect(results).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should throw on non-ok response', async () => {
      spyOnFetch({ error: 'bad request' }, false, 400);

      await expect(service.search('test')).rejects.toThrow('RAG API error: 400');
    });

    it('should NOT retry on 429 rate limit (bug fix: isClientError string never matched, 4xx was retried with backoff)', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 429,
        json: vi.fn().mockResolvedValue({ error: 'quota exceeded' }),
        text: vi.fn().mockResolvedValue(''),
      } as unknown as Response);

      await expect(service.search('test')).rejects.toThrow('RAG API error: 429');

      // 4xx 客户端错误不应重试：只调用一次，无退避等待
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('batchSearch', () => {
    it('should call batch search API', async () => {
      const batchResults = [mockResults, mockResults];
      spyOnFetch(batchResults);

      const results = await service.batchSearch(['query1', 'query2']);

      expect(globalThis.fetch).toHaveBeenCalledWith(
        'http://test:8000/api/rag/batch-search',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(results).toEqual(batchResults);
    });

    it('should return empty array for empty queries', async () => {
      const fetchSpy = spyOnFetch([]);
      const results = await service.batchSearch([]);

      expect(results).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('addDocuments', () => {
    it('should call add documents API', async () => {
      spyOnFetch(true);

      const result = await service.addDocuments('knowledge', [
        { id: '1', text: 'test', metadata: { source: 'knowledge' } },
      ]);

      expect(result).toBe(true);
    });

    it('should return true for empty documents', async () => {
      const fetchSpy = spyOnFetch(true);
      const result = await service.addDocuments('knowledge', []);

      expect(result).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('retrieveContext', () => {
    it('should assemble context from multiple collections', async () => {
      const knowledgeResults: RAGSearchResult[] = [
        { id: 'k1', score: 0.9, text: '知识要点', metadata: { source: 'knowledge' } },
      ];
      const textbookResults: RAGSearchResult[] = [
        { id: 't1', score: 0.8, text: '教材内容', metadata: { source: 'textbook' } },
      ];
      const questionResults: RAGSearchResult[] = [
        { id: 'q1', score: 0.7, text: '相关题目', metadata: { source: 'question' } },
      ];

      let callCount = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        callCount++;
        const data =
          callCount === 1
            ? knowledgeResults
            : callCount === 2
              ? textbookResults
              : questionResults;
        return {
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue(data),
          text: vi.fn().mockResolvedValue(''),
        } as unknown as Response;
      });

      const context = await service.retrieveContext('二叉树遍历');

      expect(context.knowledge).toEqual(['知识要点']);
      expect(context.textbook).toEqual(['教材内容']);
      expect(context.questions).toEqual(['相关题目']);
      expect(context.combined).toContain('知识要点');
      expect(context.combined).toContain('教材内容');
      expect(context.combined).toContain('相关题目');
    });

    it('should return empty context for empty query', async () => {
      const context = await service.retrieveContext('');

      expect(context).toEqual({
        knowledge: [],
        textbook: [],
        questions: [],
        combined: '',
      });
    });

    it('should pass subject as filter', async () => {
      spyOnFetch([]);

      await service.retrieveContext('排序算法', '数据结构');

      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: expect.stringContaining('"subject":"数据结构"'),
        }),
      );
    });
  });

  describe('config', () => {
    it('should update config', () => {
      service.updateConfig({ timeout: 10000 });

      expect(service.getConfig().timeout).toBe(10000);
    });

    it('should return config copy', () => {
      const config = service.getConfig();
      config.timeout = 999;

      expect(service.getConfig().timeout).not.toBe(999);
    });
  });
});
