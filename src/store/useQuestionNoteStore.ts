import { create } from 'zustand';
import { db } from '../lib/db';
import { safeId } from '../utils/uuid';
import { useAuthStore } from './useAuthStore';
import { queueEntityDelete } from '../services/sync/entitySync';
import type { QuestionNote } from '../types';

interface QuestionNoteState {
  notes: Map<string, QuestionNote>;
  loadNote: (questionId: string) => Promise<QuestionNote | undefined>;
  saveNote: (questionId: string, content: string, extra?: Partial<Pick<QuestionNote, 'knowledgePoint' | 'pdfMaterialId' | 'pdfPage'>>) => Promise<QuestionNote>;
  deleteNote: (questionId: string) => Promise<void>;
  clearNotes: () => void;
}

function getUserId() {
  return useAuthStore.getState().currentUser?.id || 'main';
}

export const useQuestionNoteStore = create<QuestionNoteState>((set, get) => ({
  notes: new Map(),

  loadNote: async (questionId: string) => {
    const existing = get().notes.get(questionId);
    if (existing) return existing;
    const userId = getUserId();
    const note = await db.questionNotes
      .where('questionId').equals(questionId)
      .and(n => n.userId === userId)
      .first();
    if (note) {
      set(state => {
        const next = new Map(state.notes);
        next.set(questionId, note);
        return { notes: next };
      });
    }
    return note;
  },

  saveNote: async (questionId: string, content: string, extra) => {
    const now = Date.now();
    const userId = getUserId();
    const existing = await db.questionNotes
      .where('questionId').equals(questionId)
      .and(n => n.userId === userId)
      .first();
    let note: QuestionNote;
    if (existing) {
      note = { ...existing, content, ...extra, updatedAt: now, syncStatus: 'pending' };
      await db.questionNotes.put(note);
    } else {
      note = {
        id: safeId(),
        questionId,
        userId,
        content,
        ...extra,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };
      await db.questionNotes.add(note);
    }
    set(state => {
      const next = new Map(state.notes);
      next.set(questionId, note);
      return { notes: next };
    });
    return note;
  },

  deleteNote: async (questionId: string) => {
    const userId = getUserId();
    const notes = await db.questionNotes
      .where('questionId').equals(questionId)
      .and(n => n.userId === userId)
      .toArray();
    await db.questionNotes.bulkDelete(notes.map(n => n.id));
    // 删除传播：'main'（未登录期）笔记不上云，无需墓碑
    if (userId !== 'main') {
      const deletedAt = Date.now();
      for (const n of notes) queueEntityDelete(userId, 'question_note', n.id, deletedAt);
    }
    set(state => {
      const next = new Map(state.notes);
      next.delete(questionId);
      return { notes: next };
    });
  },

  clearNotes: () => {
    set({ notes: new Map() });
  },
}));
