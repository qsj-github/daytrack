import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mapWithRAG, batchMapWithRAG } from '../ragKnowledgeMapper';
import type { PracticeQuestion } from '@/types';
import type { RAGSearchResult, RAGSearchOptions } from '@/services/rag/types';

const mockQuestion: PracticeQuestion = {
  id: 'q-001',
  type: 'choice',
  question: '以下关于二叉树遍历的说法中，正确的是',
  options: ['A. 前序遍历', 'B. 中序遍历', 'C. 后序遍历', 'D. 层序遍历'],
  answer: 'B',
  source: 'exam',
  subject: '数据结构',
  difficulty: 'medium',
};

const mockRAGResults: RAGSearchResult[] = [
  {
    id: 'rag-doc-1',
    score: 0.92,
    text: '二叉树遍历是数据结构的核心概念',
    metadata: { source: 'knowledge', subject: '数据结构', nodeId: 'ds-binary-tree-traversal' },
  },
  {
    id: 'rag-doc-2',
    score: 0.85,
    text: '树是一种非线性数据结构',
    metadata: { source: 'knowledge', subject: '数据结构', nodeId: 'ds-tree-structure' },
  },
  {
    id: 'rag-doc-3',
    score: 0.78,
    text: '图的遍历与树的遍历类似',
    metadata: { source: 'knowledge', subject: '数据结构', nodeId: 'ds-graph-traversal' },
  },
];

function createMockRAGService(results?: RAGSearchResult[], shouldFail = false) {
  return {
    search: vi.fn().mockImplementation(
      async (_query: string, _options?: RAGSearchOptions) => {
        if (shouldFail) throw new Error('RAG service unavailable');
        return results ?? mockRAGResults;
      },
    ),
  };
}

describe('ragKnowledgeMapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('mapWithRAG', () => {
    it('should return RAGKnowledgeMapping with correct structure', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      expect(result).toHaveProperty('questionId', 'q-001');
      expect(result).toHaveProperty('knowledgePoints');
      expect(Array.isArray(result.knowledgePoints)).toBe(true);
    });

    it('should extract nodeId from RAG results metadata', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      const nodeIds = result.knowledgePoints.map((kp) => kp.nodeId);
      const hasRAGNode = nodeIds.some((id) =>
        ['ds-binary-tree-traversal', 'ds-tree-structure', 'ds-graph-traversal'].includes(id),
      );
      expect(hasRAGNode).toBe(true);
    });

    it('should set source as "rag" for RAG-derived points', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      const ragPoints = result.knowledgePoints.filter((kp) => kp.source === 'rag');
      expect(ragPoints.length).toBeGreaterThan(0);
    });

    it('should set confidence in 0-1 range', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      for (const kp of result.knowledgePoints) {
        expect(kp.confidence).toBeGreaterThanOrEqual(0);
        expect(kp.confidence).toBeLessThanOrEqual(1);
      }
    });

    it('should return top-3 knowledge points sorted by confidence desc', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      expect(result.knowledgePoints.length).toBeLessThanOrEqual(3);
      const confidences = result.knowledgePoints.map((kp) => kp.confidence);
      for (let i = 1; i < confidences.length; i++) {
        expect(confidences[i - 1]).toBeGreaterThanOrEqual(confidences[i]!);
      }
    });

    it('should call RAG search with knowledge collection', async () => {
      const ragService = createMockRAGService();
      await mapWithRAG(mockQuestion, ragService);

      expect(ragService.search).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ collection: 'knowledge' }),
      );
    });

    it('should fallback to keyword matching when RAG fails', async () => {
      const failingRAG = createMockRAGService(undefined, true);
      const result = await mapWithRAG(mockQuestion, failingRAG);

      expect(result.questionId).toBe('q-001');
      expect(result.knowledgePoints).toBeDefined();
      expect(Array.isArray(result.knowledgePoints)).toBe(true);
      for (const kp of result.knowledgePoints) {
        expect(kp.source).toBe('keyword');
      }
    });

    it('should merge RAG and keyword results with source "merged"', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      const merged = result.knowledgePoints.filter((kp) => kp.source === 'merged');
      const ragOnly = result.knowledgePoints.filter((kp) => kp.source === 'rag');
      const kwOnly = result.knowledgePoints.filter((kp) => kp.source === 'keyword');
      expect(merged.length + ragOnly.length + kwOnly.length).toBe(
        result.knowledgePoints.length,
      );
    });

    it('should deduplicate nodeId across RAG and keyword sources', async () => {
      const ragService = createMockRAGService();
      const result = await mapWithRAG(mockQuestion, ragService);

      const nodeIds = result.knowledgePoints.map((kp) => kp.nodeId);
      const unique = new Set(nodeIds);
      expect(nodeIds.length).toBe(unique.size);
    });

    it('should handle empty RAG results by falling back to keywords', async () => {
      const emptyRAG = createMockRAGService([]);
      const result = await mapWithRAG(mockQuestion, emptyRAG);

      expect(result.knowledgePoints).toBeDefined();
      for (const kp of result.knowledgePoints) {
        expect(kp.source).toBe('keyword');
      }
    });
  });

  describe('batchMapWithRAG', () => {
    it('should map multiple questions', async () => {
      const ragService = createMockRAGService();
      const questions = [
        mockQuestion,
        { ...mockQuestion, id: 'q-002', question: '关于栈和队列' },
      ];

      const results = await batchMapWithRAG(questions, ragService);

      expect(results.length).toBe(2);
      expect(results[0]!.questionId).toBe('q-001');
      expect(results[1]!.questionId).toBe('q-002');
    });

    it('should return empty array for empty input', async () => {
      const ragService = createMockRAGService();
      const results = await batchMapWithRAG([], ragService);
      expect(results).toEqual([]);
    });
  });
});
