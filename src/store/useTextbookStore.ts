import { create } from 'zustand';
import { db } from '@/lib/db';
import { textbookService } from '@/services/textbookService';
import type { ChapterProgress } from '@/types';

interface TextbookState {
  activeNodeId: string | null;
  progress: ChapterProgress[];

  setActiveNodeId: (id: string | null) => void;
  loadProgress: (userId: string, subjectId: string) => Promise<void>;
  upsertProgress: (p: ChapterProgress) => Promise<void>;
  markAsReading: (userId: string, subjectId: string, nodeId: string, scrollProgress?: number) => Promise<void>;
  markAsCompletedIfEligible: (
    userId: string, subjectId: string, nodeId: string,
    readingMs: number, scrollProgress: number,
  ) => Promise<void>;
}

const READING_INCREMENT_MS = 5000;
const COMPLETION_THRESHOLD_MS = 60000;
const COMPLETION_THRESHOLD_SCROLL = 0.5;

// loadProgress 请求序号：快速切换科目时，仅最新请求的响应写入 store，
// 避免乱序返回导致 store.progress 被错误科目的条目污染。
let _loadProgressSeq = 0;

export const useTextbookStore = create<TextbookState>((set, get) => ({
  activeNodeId: null,
  progress: [],

  setActiveNodeId: (id) => set({ activeNodeId: id }),

  loadProgress: async (userId, subjectId) => {
    const seq = ++_loadProgressSeq;
    try {
      const progress = await textbookService.getProgress(userId, subjectId);
      // 仅当此次请求仍为最新时才写入，丢弃乱序返回的过期响应
      if (seq !== _loadProgressSeq) return;
      set({ progress });
    } finally {
      // 保留 finally 块结构以便未来扩展，但不再操作 isLoading
    }
  },

  upsertProgress: async (p) => {
    await textbookService.upsertProgress(p);
    set((state) => ({
      progress: [
        ...state.progress.filter((item) => item.id !== p.id),
        p,
      ],
    }));
  },

  markAsReading: async (userId, subjectId, nodeId, scrollProgress) => {
    const id = `${userId}:${subjectId}:${nodeId}`;
    let existing = get().progress.find((p) => p.id === id);
    // 内存未命中（loadProgress 未完成/刚切换科目）时回查 DB，
    // 避免用默认值覆盖已累计的 readingMs/scrollPosition 及 completed 状态
    if (!existing) {
      existing = await db.chapterProgress.get(id);
    }
    const now = Date.now();
    await get().upsertProgress({
      id,
      userId,
      subjectId,
      nodeId,
      status: existing?.status === 'completed' ? 'completed' : 'reading',
      lastReadAt: now,
      readingMs: (existing?.readingMs || 0) + READING_INCREMENT_MS,
      // 进度只增不减：翻回前面页面时不回退已完成度
      scrollPosition: Math.max(scrollProgress ?? 0, existing?.scrollPosition || 0),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
  },

  markAsCompletedIfEligible: async (userId, subjectId, nodeId, readingMs, scrollProgress) => {
    if (readingMs < COMPLETION_THRESHOLD_MS) return;
    if (scrollProgress < COMPLETION_THRESHOLD_SCROLL) return;
    const id = `${userId}:${subjectId}:${nodeId}`;
    const existing = get().progress.find((p) => p.id === id);
    if (!existing || existing.status === 'completed') return;
    await get().upsertProgress({
      ...existing,
      status: 'completed',
      updatedAt: Date.now(),
    });
  },
}));
