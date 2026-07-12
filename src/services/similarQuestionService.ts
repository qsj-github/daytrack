import type { PracticeQuestion } from '@/types';
import { initQuestionBank, getTextbookQuestions, getExamQuestionsById } from '@/data/questions';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS } from '@/data/questions/subjectsConfig';

export interface SimilarQuestionOptions {
  limit?: number;
  excludeAnswered?: boolean;
  answeredIds?: Set<string>;
  sameType?: boolean;
}

const DEFAULT_OPTIONS: Required<SimilarQuestionOptions> = {
  limit: 3,
  excludeAnswered: true,
  answeredIds: new Set(),
  sameType: false,
};

function collectAllQuestions(): PracticeQuestion[] {
  const all: PracticeQuestion[] = [];
  for (const subject of TEXTBOOK_SUBJECTS) {
    const qs = getTextbookQuestions(subject.id);
    all.push(...qs);
  }
  for (const exam of EXAM_SUBJECTS) {
    const qs = getExamQuestionsById(exam.id);
    all.push(...qs);
  }
  return all;
}

export async function getSimilarQuestions(
  question: PracticeQuestion,
  options: SimilarQuestionOptions = {},
): Promise<PracticeQuestion[]> {
  await initQuestionBank();
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const { limit, excludeAnswered, answeredIds, sameType } = opts;

  const pool = collectAllQuestions();
  if (pool.length === 0) return [];

  const candidates: { q: PracticeQuestion; score: number }[] = [];

  for (const q of pool) {
    if (q.id === question.id) continue;
    if (excludeAnswered && answeredIds.has(q.id)) continue;
    if (sameType && q.type !== question.type) continue;

    let score = 0;
    if (question.nodeId && q.nodeId === question.nodeId) {
      score += 100;
    }
    if (question.subject && q.subject === question.subject) {
      score += 20;
    }
    if (question.chapter && q.chapter === question.chapter) {
      score += 15;
    }
    if (q.type === question.type) {
      score += 10;
    }
    if (q.difficulty === question.difficulty) {
      score += 5;
    }

    if (score > 0) candidates.push({ q, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit).map(c => c.q);
}

export async function getSimilarQuestionsById(
  questionId: string,
  options?: SimilarQuestionOptions,
): Promise<PracticeQuestion[]> {
  await initQuestionBank();
  const all = collectAllQuestions();
  const q = all.find(x => x.id === questionId);
  if (!q) return [];
  return getSimilarQuestions(q, options);
}
