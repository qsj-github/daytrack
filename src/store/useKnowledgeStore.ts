import { create } from 'zustand';
import { db } from '../lib/db';
import { initializeKnowledgeBase, getChaptersBySubject } from '../data/knowledgeBase';
import { type KnowledgeEntry } from '../types';

interface KnowledgeState {
  entries: KnowledgeEntry[];
  selectedSubject: string | null;
  selectedChapter: string | null;
  selectedEntry: KnowledgeEntry | null;
  isLoading: boolean;

  initialize: () => Promise<void>;
  fetchBySubject: (subject: string) => Promise<void>;
  getChapters: () => string[];
  selectEntry: (entry: KnowledgeEntry | null) => void;

  importPdfAsMaterial: (entryId: string, file: File) => Promise<string | undefined>;
}

export const useKnowledgeStore = create<KnowledgeState>((set, get) => ({
  entries: [],
  selectedSubject: null,
  selectedChapter: null,
  selectedEntry: null,
  isLoading: false,

  initialize: async () => {
    set({ isLoading: true });
    await initializeKnowledgeBase();
    set({ isLoading: false });
  },

  fetchBySubject: async (subject) => {
    set({ isLoading: true, selectedSubject: subject, selectedChapter: null, selectedEntry: null });
    const entries = await db.knowledgeEntries
      .where('subject')
      .equals(subject)
      .toArray();
    set({ entries, isLoading: false });
  },

  getChapters: () => {
    const { selectedSubject } = get();
    if (!selectedSubject) return [];
    return getChaptersBySubject(selectedSubject);
  },

  selectEntry: (entry) => {
    set({ selectedEntry: entry });
  },

  importPdfAsMaterial: async (entryId, file) => {
    const seed = await db.knowledgeEntries.get(entryId);
    if (!seed) return;

    const arrayBuffer = new Uint8Array(await file.arrayBuffer());
    const { useMaterialStore } = await import('./useMaterialStore');

    const materialId = await useMaterialStore.getState().addMaterial({
      title: seed.title,
      type: 'pdf',
      url: null,
      pdfData: arrayBuffer,
      tags: seed.tags,
      difficulty: seed.difficulty,
      learningPathId: null,
      order: 0,
    });
    return materialId;
  },
}));
