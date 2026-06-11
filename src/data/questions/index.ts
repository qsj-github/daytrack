import type { PracticeQuestion, QuestionSource } from '../../types';
import { TEXTBOOK_SUBJECTS, EXAM_YEARS } from './subjectsConfig';

let textbookCache: Map<string, PracticeQuestion[]> = new Map();
let chapterCache: Map<string, Set<string>> = new Map();
let initPromise: Promise<void> | null = null;

/** 对原始 JSON 数据补全缺失字段（source/sourceLabel） */
function enrichQuestion(raw: PracticeQuestion, subjectName: string): PracticeQuestion {
  return {
    ...raw,
    source: (raw.source || 'textbook') as QuestionSource,
    sourceLabel: raw.sourceLabel || subjectName,
  };
}

async function ensureTextbookLoaded(): Promise<void> {
  if (textbookCache.size > 0) return;

  for (const subject of TEXTBOOK_SUBJECTS) {
    const module = await subject.file();
    const rawQuestions = module.default as unknown as PracticeQuestion[];
    const questions = rawQuestions.map(q => enrichQuestion(q, subject.name));
    textbookCache.set(subject.id, questions);

    const subjectChapters = new Set<string>();
    for (const q of questions) {
      if (q.chapter) subjectChapters.add(q.chapter);
    }
    chapterCache.set(subject.id, subjectChapters);
  }
}

function ensureInit(): void {
  if (textbookCache.size === 0 && initPromise === null) {
    initPromise = ensureTextbookLoaded().catch(() => {});
  }
}

export async function initQuestionBank(): Promise<void> {
  ensureInit();
  if (initPromise) await initPromise;
}

export function getTextbookQuestions(subject: string, chapter?: string): PracticeQuestion[] {
  ensureInit();
  const questions = textbookCache.get(subject);
  if (!questions) return [];
  if (!chapter) return questions;
  return questions.filter((q) => q.chapter === chapter);
}

export function getQuestionById(id: string): PracticeQuestion | undefined {
  ensureInit();
  for (const questions of textbookCache.values()) {
    const found = questions.find(q => q.id === id);
    if (found) return found;
  }
  return undefined;
}

export function getExamQuestions(_year: number): PracticeQuestion[] {
  return [];
}

export function getAvailableYears(): number[] {
  return EXAM_YEARS;
}

export function getAvailableChapters(subject: string): string[] {
  ensureInit();
  if (!chapterCache) return [];
  const chapters = chapterCache.get(subject);
  return chapters ? [...chapters] : [];
}

export function getAllSubjects(): { id: string; name: string }[] {
  return TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));
}

/** 按条件筛选题目（用于 AI 组卷等场景） */
export function filterQuestions(opts: {
  subject?: string;
  chapter?: string;
  source?: QuestionSource;
  difficulty?: 'easy' | 'medium' | 'hard';
  year?: number;
  limit?: number;
}): PracticeQuestion[] {
  ensureInit();
  let results: PracticeQuestion[] = [];

  if (opts.subject) {
    const pool = textbookCache.get(opts.subject);
    if (pool) results = [...pool];
  } else {
    for (const pool of textbookCache.values()) {
      results.push(...pool);
    }
  }

  if (opts.chapter) results = results.filter(q => q.chapter === opts.chapter);
  if (opts.source) results = results.filter(q => q.source === opts.source);
  if (opts.difficulty) results = results.filter(q => q.difficulty === opts.difficulty);
  if (opts.year) results = results.filter(q => q.year === opts.year);
  if (opts.limit && opts.limit > 0) results = results.slice(0, opts.limit);

  return results;
}

/** 获取题库统计信息 */
export function getQuestionBankStats(): {
  total: number;
  bySubject: Record<string, number>;
  byDifficulty: Record<string, number>;
  bySource: Record<string, number>;
} {
  ensureInit();
  const bySubject: Record<string, number> = {};
  const byDifficulty: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  let total = 0;

  for (const [subjectId, questions] of textbookCache) {
    bySubject[subjectId] = questions.length;
    total += questions.length;
    for (const q of questions) {
      byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
      bySource[q.source] = (bySource[q.source] || 0) + 1;
    }
  }

  return { total, bySubject, byDifficulty, bySource };
}
