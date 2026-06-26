import { ragExplainDiagnose } from './rag/streamService';
import type { ErrorGeneCategory, ErrorGeneTag, PracticeQuestion, PracticeRecord, WeaknessPlan } from '../types';

interface ErrorGeneAnalysisResult {
  genes: Array<{
    category: ErrorGeneCategory;
    knowledgePoint: string;
    reason: string;
    confidence: number;
    suggestion: string;
  }>;
  weakPlan: {
    learningMaterial: string;
    practiceStrategy: string;
  };
}

export async function analyzeErrorGenes(
  record: PracticeRecord,
  question: PracticeQuestion | undefined,
): Promise<ErrorGeneAnalysisResult | null> {
  try {
    const result = await ragExplainDiagnose({
      text: question?.question || `题目 ID: ${record.questionId}`,
      options: question?.options,
      answer: record.correctAnswer,
      userAnswer: record.userAnswer,
      subject: record.subject,
      chapter: record.chapter,
    });

    const gene = {
      category: result.category as ErrorGeneCategory,
      knowledgePoint: result.knowledge_point,
      reason: result.reason,
      confidence: result.confidence,
      suggestion: result.suggestion,
    };

    return {
      genes: [gene],
      weakPlan: {
        learningMaterial: result.suggestion,
        practiceStrategy: result.suggestion,
      },
    };
  } catch {
    return null;
  }
}

export function createErrorGeneTags(
  result: ErrorGeneAnalysisResult,
  recordId: string,
): ErrorGeneTag[] {
  return result.genes.map((g, i) => ({
    id: `${recordId}-gene-${i}`,
    recordId,
    category: g.category,
    knowledgePoint: g.knowledgePoint,
    reason: g.reason,
    confidence: g.confidence,
    suggestion: g.suggestion,
    createdAt: Date.now(),
  }));
}

export function createWeaknessPlan(
  result: ErrorGeneAnalysisResult,
  record: PracticeRecord,
  userId: string,
): WeaknessPlan[] {
  return result.genes.map((g) => ({
    id: `${record.subject}-${g.knowledgePoint}-${g.category}`.replace(/\s+/g, '-').toLowerCase(),
    userId,
    subject: record.subject,
    knowledgePoint: g.knowledgePoint,
    errorCategory: g.category,
    phase: 'detected',
    mastery: 0,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds: [record.id],
    practiceCount: 0,
    correctCount: 0,
    detectedAt: Date.now(),
    lastPracticedAt: Date.now(),
    nextReviewAt: Date.now() + 24 * 60 * 60 * 1000,
    learningMaterial: result.weakPlan.learningMaterial,
    practiceStrategy: result.weakPlan.practiceStrategy,
  }));
}
