import { create } from 'zustand';
import { getTextbook, getKnowledgeSubjects } from '../data/knowledge';
import { CATEGORIES, type ExamCategory, type ExamSubject } from '../data/categories';
import type { KnowledgeTextbook, KnowledgePoint } from '../types';

interface KnowledgeState {
  categories: ExamCategory[];
  selectedCategory: ExamCategory | null;
  subjects: ExamSubject[];
  selectedSubject: string | null;
  textbook: KnowledgeTextbook | null;
  selectedPoint: KnowledgePoint | null;
  chapterTitle: string | null;
  sectionTitle: string | null;
  isLoading: boolean;

  initCategories: () => void;
  selectCategory: (categoryId: string) => void;
  clearCategory: () => void;
  initSubjects: (categoryId?: string) => void;
  selectSubject: (subjectId: string) => Promise<void>;
  selectPoint: (point: KnowledgePoint, chapterTitle: string, sectionTitle: string) => void;
}

export const useKnowledgeStore = create<KnowledgeState>((set) => ({
  categories: [],
  selectedCategory: null,
  subjects: [],
  selectedSubject: null,
  textbook: null,
  selectedPoint: null,
  chapterTitle: null,
  sectionTitle: null,
  isLoading: false,

  initCategories: () => {
    set({ categories: CATEGORIES });
  },

  selectCategory: (categoryId) => {
    const category = CATEGORIES.find(c => c.id === categoryId) || null;
    if (!category) return;
    const allSubjects = category.groups.flatMap(g => g.subjects);
    set({
      selectedCategory: category,
      subjects: allSubjects,
      selectedSubject: null,
      textbook: null,
      selectedPoint: null,
    });
    if (allSubjects.length > 0) {
      const firstId = allSubjects[0].id;
      set({ selectedSubject: firstId, isLoading: true });
      getTextbook(firstId).then(textbook => {
        set({ textbook, isLoading: false });
      });
    }
  },

  clearCategory: () => {
    set({
      selectedCategory: null,
      subjects: [],
      selectedSubject: null,
      textbook: null,
      selectedPoint: null,
      chapterTitle: null,
      sectionTitle: null,
    });
  },

  initSubjects: (categoryId) => {
    if (categoryId) {
      const category = CATEGORIES.find(c => c.id === categoryId);
      if (category) {
        const allSubjects = category.groups.flatMap(g => g.subjects);
        set({ selectedCategory: category, subjects: allSubjects });
        return;
      }
    }
    const legacySubjects = getKnowledgeSubjects();
    set({ subjects: legacySubjects.map(s => ({ ...s, icon: '📖' })) });
  },

  selectSubject: async (subjectId) => {
    set({ isLoading: true, selectedSubject: subjectId, selectedPoint: null, textbook: null });
    const textbook = await getTextbook(subjectId);
    set({ textbook, isLoading: false });
  },

  selectPoint: (point, chapterTitle, sectionTitle) => {
    set({ selectedPoint: point, chapterTitle, sectionTitle });
  },
}));
