import { ragExplainDiagnose } from './rag/streamService';
import type { ErrorGeneCategory, ErrorGeneTag, PracticeQuestion, PracticeRecord, WeaknessPlan } from '../types';

/** 合法的错因基因类别（与 ErrorGeneCategory 联合类型一致） */
const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  'concept-forgotten',
  'concept-misunderstood',
  'application-failure',
  'confusion',
  'misreading',
  'careless',
  'calculation',
  'method',
  'time-pressure',
  'logic-gap',
  'knowledge-gap',
  'unknown',
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface ErrorGeneAnalysisResult {
  genes: {
    category: ErrorGeneCategory;
    knowledgePoint: string;
    reason: string;
    confidence: number;
    suggestion: string;
  }[];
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

    // LLM 输出不可信：类别/知识点不合法或知识点为空时走失败路径（返回 null），
    // 避免畸形记录被写入 errorGenes / weakPlans
    const knowledgePoint = (result.knowledge_point ?? '').trim();
    if (!VALID_CATEGORIES.has(result.category) || !knowledgePoint) {
      return null;
    }
    const confidence = typeof result.confidence === 'number' && Number.isFinite(result.confidence)
      ? clamp(result.confidence, 0, 1)
      : 0;

    const gene = {
      category: result.category as ErrorGeneCategory,
      knowledgePoint,
      reason: result.reason,
      confidence,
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
    // id 含 userId 前缀:多账号同浏览器不共用补弱计划(与 v23 迁移/登录合并同一命名规则)
    id: `${userId}:${record.subject}-${g.knowledgePoint}-${g.category}`
      .replace(/\s+/g, '-')
      .toLowerCase(),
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
