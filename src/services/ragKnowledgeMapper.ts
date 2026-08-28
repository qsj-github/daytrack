import { mapQuestionToKnowledgePoints } from './knowledgeMappingService';
import type { RAGSearchResult } from './rag/types';
import type { PracticeQuestion } from '@/types';

export interface KnowledgePoint {
  nodeId: string;
  confidence: number;
  source: 'rag' | 'keyword' | 'merged';
}

export interface RAGKnowledgeMapping {
  questionId: string;
  knowledgePoints: KnowledgePoint[];
}

interface RAGServiceLike {
  search(query: string, options?: { collection?: string; topK?: number; filter?: Record<string, unknown> }): Promise<RAGSearchResult[]>;
}

function normalizeRAGScore(score: number): number {
  return Math.min(Math.max(score, 0), 1);
}

function buildQueryText(q: PracticeQuestion): string {
  const parts: string[] = [q.question || ''];
  if (q.options) parts.push(...q.options.filter(Boolean));
  return parts.join(' ');
}

function extractRAGPoints(results: RAGSearchResult[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of results) {
    const nodeId = r.metadata?.nodeId;
    if (nodeId && !map.has(nodeId)) {
      map.set(nodeId, normalizeRAGScore(r.score));
    }
  }
  return map;
}

function extractKeywordPoints(q: PracticeQuestion): Map<string, number> {
  const mapping = mapQuestionToKnowledgePoints(q);
  const map = new Map<string, number>();
  const len = mapping.knowledgeNodeIds.length;
  for (let i = 0; i < len; i++) {
    const nodeId = mapping.knowledgeNodeIds[i];
    if (nodeId === undefined) continue;
    const confidence = (len - i) / len;
    map.set(nodeId, confidence);
  }
  return map;
}

function mergePoints(
  ragPoints: Map<string, number>,
  kwPoints: Map<string, number>,
): KnowledgePoint[] {
  const allNodeIds = new Set([...ragPoints.keys(), ...kwPoints.keys()]);
  const result: KnowledgePoint[] = [];

  for (const nodeId of allNodeIds) {
    const ragScore = ragPoints.get(nodeId);
    const kwScore = kwPoints.get(nodeId);

    if (ragScore !== undefined && kwScore !== undefined) {
      const confidence = Math.min(
        1,
        (ragScore + kwScore) / 2 + 0.1,
      );
      result.push({ nodeId, confidence, source: 'merged' });
    } else if (ragScore !== undefined) {
      result.push({ nodeId, confidence: ragScore, source: 'rag' });
    } else if (kwScore !== undefined) {
      result.push({ nodeId, confidence: kwScore, source: 'keyword' });
    }
  }

  result.sort((a, b) => b.confidence - a.confidence);
  return result.slice(0, 3);
}

export async function mapWithRAG(
  question: PracticeQuestion,
  ragService: RAGServiceLike,
): Promise<RAGKnowledgeMapping> {
  let ragPoints = new Map<string, number>();

  try {
    const results = await ragService.search(buildQueryText(question), {
      collection: 'knowledge',
      topK: 3,
      filter: question.subject ? { subject: question.subject } : undefined,
    });
    ragPoints = extractRAGPoints(results);
  } catch {
    // RAG unavailable — degrade to pure keyword
  }

  const kwPoints = extractKeywordPoints(question);

  const hasRAG = ragPoints.size > 0;
  const hasKW = kwPoints.size > 0;

  let knowledgePoints: KnowledgePoint[];

  if (hasRAG && hasKW) {
    knowledgePoints = mergePoints(ragPoints, kwPoints);
  } else if (hasRAG) {
    knowledgePoints = Array.from(ragPoints.entries())
      .map(([nodeId, confidence]) => ({ nodeId, confidence, source: 'rag' as const }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);
  } else {
    knowledgePoints = Array.from(kwPoints.entries())
      .map(([nodeId, confidence]) => ({ nodeId, confidence, source: 'keyword' as const }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);
  }

  return { questionId: question.id, knowledgePoints };
}

export async function batchMapWithRAG(
  questions: PracticeQuestion[],
  ragService: RAGServiceLike,
): Promise<RAGKnowledgeMapping[]> {
  return Promise.all(questions.map((q) => mapWithRAG(q, ragService)));
}
