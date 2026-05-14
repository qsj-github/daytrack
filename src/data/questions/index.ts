import type { PracticeQuestion } from '../../types';
import { TEXTBOOK_SUBJECTS, EXAM_YEARS } from './subjectsConfig';

let textbookCache: PracticeQuestion[] | null = null;
let chapterCache: Map<string, Set<string>> | null = null;
let initPromise: Promise<void> | null = null;

async function ensureTextbookLoaded(): Promise<void> {
  if (textbookCache !== null) return;
  const all: PracticeQuestion[] = [];
  const chapters = new Map<string, Set<string>>();

  for (const subject of TEXTBOOK_SUBJECTS) {
    const module = await subject.file();
    const questions = module.default as unknown as PracticeQuestion[];
    all.push(...questions);

    const subjectChapters = new Set<string>();
    for (const q of questions) {
      if (q.chapter) subjectChapters.add(q.chapter);
    }
    chapters.set(subject.id, subjectChapters);
  }

  textbookCache = all;
  chapterCache = chapters;
}

function ensureInit(): void {
  if (textbookCache === null && initPromise === null) {
    initPromise = ensureTextbookLoaded().catch(() => {});
  }
}

export async function initQuestionBank(): Promise<void> {
  ensureInit();
  if (initPromise) await initPromise;
}

export function getTextbookQuestions(subject: string, chapter?: string): PracticeQuestion[] {
  ensureInit();
  if (!textbookCache) return [];
  let filtered = textbookCache.filter((q) => q.subject === subject);
  if (chapter) filtered = filtered.filter((q) => q.chapter === chapter);
  return filtered;
}

export function getQuestionById(id: string): PracticeQuestion | undefined {
  ensureInit();
  if (!textbookCache) return undefined;
  return textbookCache.find(q => q.id === id);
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
