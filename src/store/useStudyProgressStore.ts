import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import type { StudyRound, SubjectProgress } from '../types';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface StudyProgressState {
  progressList: SubjectProgress[];
  isLoading: boolean;

  fetchAll: () => Promise<void>;
  getProgress: (subject: string) => SubjectProgress | undefined;

  markChapterCompleted: (subject: string, chapter: string) => Promise<void>;
  resetCompletedChapters: (subject: string) => Promise<void>;
  startRound2: (subject: string) => Promise<void>;
  recordMockExamScore: (subject: string, score: number, total: number) => Promise<void>;
}

export const useStudyProgressStore = create<StudyProgressState>((set, get) => ({
  progressList: [],
  isLoading: false,

  fetchAll: async () => {
    set({ isLoading: true });
    const userId = getUserId();
    const list = await db.subjectProgress
      .where('userId')
      .equals(userId)
      .toArray();
    set({ progressList: list, isLoading: false });
  },

  getProgress: (subject: string) => {
    return get().progressList.find((p) => p.subject === subject);
  },

  markChapterCompleted: async (subject: string, chapter: string) => {
    const userId = getUserId();
    const id = `${userId}-${subject}`;
    let existing = await db.subjectProgress.get(id);

    if (!existing) {
      existing = {
        id,
        userId,
        subject,
        currentRound: 'round1',
        chaptersCompleted: [chapter],
        mockExamScores: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.subjectProgress.add(existing);
    } else {
      if (!existing.chaptersCompleted.includes(chapter)) {
        existing.chaptersCompleted = [...existing.chaptersCompleted, chapter];
      }
      existing.updatedAt = Date.now();
      await db.subjectProgress.put(existing);
    }

    await get().fetchAll();
  },

  resetCompletedChapters: async (subject: string) => {
    const userId = getUserId();
    const id = `${userId}-${subject}`;
    const existing = await db.subjectProgress.get(id);
    if (!existing) return;

    existing.chaptersCompleted = [];
    existing.updatedAt = Date.now();
    await db.subjectProgress.put(existing);
    await get().fetchAll();
  },

  startRound2: async (subject: string) => {
    const userId = getUserId();
    const id = `${userId}-${subject}`;
    const existing = await db.subjectProgress.get(id);
    if (!existing) return;

    existing.currentRound = 'round2';
    existing.round1CompletedAt = existing.round1CompletedAt || Date.now();
    existing.updatedAt = Date.now();
    await db.subjectProgress.put(existing);
    await get().fetchAll();
  },

  recordMockExamScore: async (subject: string, score: number, total: number) => {
    const userId = getUserId();
    const id = `${userId}-${subject}`;
    let existing = await db.subjectProgress.get(id);

    if (!existing) {
      existing = {
        id,
        userId,
        subject,
        currentRound: 'round1',
        chaptersCompleted: [],
        mockExamScores: [{ date: Date.now(), score, total, accuracy: total > 0 ? score / total : 0 }],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.subjectProgress.add(existing);
    } else {
      existing.mockExamScores = [
        ...existing.mockExamScores,
        { date: Date.now(), score, total, accuracy: total > 0 ? score / total : 0 },
      ];
      existing.updatedAt = Date.now();
      await db.subjectProgress.put(existing);
    }

    await get().fetchAll();
  },
}));
