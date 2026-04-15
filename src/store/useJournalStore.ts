import { create } from 'zustand';
import { db } from '../lib/db';
import { JournalPage, Page } from '../types';

interface JournalStore {
  currentPage: JournalPage | null;

  loadPage: (date: string) => Promise<void>;
  savePage: (date: string, blocks: object[]) => Promise<void>;
}

export const useJournalStore = create<JournalStore>((set) => ({
  currentPage: null,

  loadPage: async (date) => {
    // 先尝试从新的 pages 表查找
    const page = await db.pages.where('date').equals(date).first() as Page | undefined;

    if (page) {
      // 从 journalPageContents 获取内容
      const content = await db.journalPageContents.get(page.id);
      set({
        currentPage: {
          id: page.id,
          date: page.date!,
          blocks: content?.blocks || [],
          createdAt: page.createdAt,
          updatedAt: page.updatedAt,
        }
      });
    } else {
      // 创建新页面
      const id = crypto.randomUUID();
      const now = Date.now();
      const newPage: Page = {
        id,
        title: date,
        type: 'journal',
        parentId: null,
        taskId: null,
        date,
        tags: [],
        createdAt: now,
        updatedAt: now,
      };

      await db.pages.add(newPage);
      await db.journalPageContents.add({ id, blocks: [] });

      set({
        currentPage: {
          id,
          date,
          blocks: [],
          createdAt: now,
          updatedAt: now,
        }
      });
    }
  },

  savePage: async (date, blocks) => {
    const page = await db.pages.where('date').equals(date).first() as Page | undefined;

    if (page) {
      await db.journalPageContents.update(page.id, { blocks });
      await db.pages.update(page.id, { updatedAt: Date.now() });

      set(state => state.currentPage?.date === date
        ? { currentPage: { ...state.currentPage!, blocks, updatedAt: Date.now() } }
        : state
      );
    }
  },
}));