import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import type { PracticeRecord } from '../types';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface WrongNoteState {
  records: PracticeRecord[];
  isLoading: boolean;
  selectedSubject: string | null;

  fetchRecords: (subject?: string) => Promise<void>;
  markAsReviewed: (recordId: string) => Promise<void>;
  deleteRecord: (recordId: string) => Promise<void>;
  getStats: () => { total: number; due: number };
}

export const useWrongNoteStore = create<WrongNoteState>((set, get) => ({
  records: [],
  isLoading: false,
  selectedSubject: null,

  fetchRecords: async (subject) => {
    set({ isLoading: true, selectedSubject: subject || null });
    const userId = getUserId();
    let collection = db.practiceRecords.where('userId').equals(userId);
    if (subject) {
      collection = collection.and(r => r.subject === subject);
    }
    const records = await collection.toArray();
    const wrongOnly = records.filter(r => !r.isCorrect);
    set({ records: wrongOnly.sort((a, b) => b.answeredAt - a.answeredAt), isLoading: false });
  },

  markAsReviewed: async (recordId) => {
    const record = get().records.find(r => r.id === recordId);
    if (!record) return;
    const now = Date.now();
    const intervals = [1, 3, 7, 15, 30];
    const nextInterval = intervals[Math.min(record.reviewedCount, intervals.length - 1)];
    await db.practiceRecords.update(recordId, {
      reviewedCount: record.reviewedCount + 1,
      lastReviewedAt: now,
      nextReviewAt: now + nextInterval * 24 * 60 * 60 * 1000,
    });
    await get().fetchRecords(get().selectedSubject || undefined);
  },

  deleteRecord: async (recordId) => {
    await db.practiceRecords.delete(recordId);
    set((state) => ({ records: state.records.filter(r => r.id !== recordId) }));
  },

  getStats: () => {
    const { records } = get();
    const total = records.length;
    const now = Date.now();
    const due = records.filter(r => !r.nextReviewAt || r.nextReviewAt <= now).length;
    return { total, due };
  },
}));
