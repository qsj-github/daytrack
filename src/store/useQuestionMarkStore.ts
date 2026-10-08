import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { queueEntityDelete } from '../services/sync/entitySync';
import type { QuestionMark, QuestionMarkType } from '../types';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface QuestionMarkState {
  marks: QuestionMark[];
  isLoading: boolean;

  fetchAll: () => Promise<void>;
  isMarked: (questionId: string, type: QuestionMarkType) => boolean;
  getMarkedIds: (type: QuestionMarkType) => Set<string>;
  toggleMark: (questionId: string, type: QuestionMarkType, subject: string, chapter?: string) => Promise<void>;
  getMarksByType: (type: QuestionMarkType) => QuestionMark[];
}

export const useQuestionMarkStore = create<QuestionMarkState>((set, get) => ({
  marks: [],
  isLoading: false,

  fetchAll: async () => {
    set({ isLoading: true });
    const userId = getUserId();
    const marks = await db.questionMarks
      .where('userId')
      .equals(userId)
      .toArray();
    set({ marks, isLoading: false });
  },

  isMarked: (questionId: string, type: QuestionMarkType) => {
    const userId = getUserId();
    return get().marks.some((m) => m.questionId === questionId && m.type === type && m.userId === userId);
  },

  getMarkedIds: (type: QuestionMarkType) => {
    const userId = getUserId();
    return new Set(
      get().marks
        .filter((m) => m.type === type && m.userId === userId)
        .map((m) => m.questionId)
    );
  },

  toggleMark: async (questionId: string, type: QuestionMarkType, subject: string, chapter?: string) => {
    const userId = getUserId();
    const id = `${userId}-${questionId}-${type}`;
    let removed = false;
    // 事务保证 get 与 delete/add 的原子性，防止快速双击产生重复标记
    await db.transaction('rw', db.questionMarks, async () => {
      const existing = await db.questionMarks.get(id);

      if (existing) {
        await db.questionMarks.delete(id);
        removed = true;
      } else {
        await db.questionMarks.add({
          id,
          questionId,
          userId,
          type,
          subject,
          chapter,
          createdAt: Date.now(),
          syncStatus: 'pending',
        });
      }
    });
    // 删除传播：'main'（未登录期）标记不上云，无需墓碑
    if (removed && userId !== 'main') {
      queueEntityDelete(userId, 'question_mark', id, Date.now());
    }

    await get().fetchAll();
  },

  getMarksByType: (type: QuestionMarkType) => {
    const userId = getUserId();
    return get().marks.filter((m) => m.type === type && m.userId === userId);
  },
}));
