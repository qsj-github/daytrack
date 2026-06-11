import type { PracticeQuestion, QuestionSource } from '../../types';
import { TEXTBOOK_SUBJECTS } from './subjectsConfig';

const textbookCache: Map<string, PracticeQuestion[]> = new Map();
const chapterCache: Map<string, Set<string>> = new Map();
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

export function getAvailableChapters(subject: string): string[] {
  ensureInit();
  if (!chapterCache) return [];
  const chapters = chapterCache.get(subject);
  return chapters ? [...chapters] : [];
}

export function getAllSubjects(): { id: string; name: string }[] {
  return TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));
}

