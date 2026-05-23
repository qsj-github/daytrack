import type { PracticeQuestion } from '../../types';
import { TEXTBOOK_SUBJECTS, EXAM_YEARS } from './subjectsConfig';

let textbookCache: Map<string, PracticeQuestion[]> = new Map();
let chapterCache: Map<string, Set<string>> = new Map();
let initPromise: Promise<void> | null = null;

async function ensureTextbookLoaded(): Promise<void> {
  if (textbookCache.size > 0) return;

  for (const subject of TEXTBOOK_SUBJECTS) {
    const module = await subject.file();
    const questions = module.default as unknown as PracticeQuestion[];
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
