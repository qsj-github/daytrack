import type { KnowledgeTextbook } from '../../types';
import { KNOWLEDGE_SUBJECTS } from './subjectsConfig';

const textbookCache: Map<string, KnowledgeTextbook> = new Map();
const loadPromises: Map<string, Promise<KnowledgeTextbook | null>> = new Map();

async function loadTextbook(subjectId: string): Promise<KnowledgeTextbook | null> {
  if (textbookCache.has(subjectId)) return textbookCache.get(subjectId)!;

  const entry = KNOWLEDGE_SUBJECTS.find((s) => s.id === subjectId);
  if (!entry) return null;

  const existing = loadPromises.get(subjectId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const module = await entry.file();
      const textbook = module.default as unknown as KnowledgeTextbook;
      textbookCache.set(subjectId, textbook);
      return textbook;
    } catch {
      return null;
    } finally {
      loadPromises.delete(subjectId);
    }
  })();

  loadPromises.set(subjectId, promise);
  return promise;
}

export async function getTextbook(subjectId: string): Promise<KnowledgeTextbook | null> {
  return loadTextbook(subjectId);
}

export function getKnowledgeSubjects(): { id: string; name: string }[] {
  return KNOWLEDGE_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));
}

export async function getKnowledgeChapters(subjectId: string): Promise<string[]> {
  const textbook = await loadTextbook(subjectId);
  if (!textbook) return [];
  return textbook.chapters.map((ch) => ch.title);
}
