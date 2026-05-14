import { create } from 'zustand';
import { db } from '../lib/db';
import { withDbError } from '../utils/dbErrorToast';
import { Page, PageType, JournalPage, JournalPageContent, DocPageContent } from '../types';

interface PageStore {
  pages: Page[];
  expandedIds: Set<string>;
  currentPageId: string | null;

  // 新增：日志编辑器当前页面
  currentJournalPage: JournalPage | null;

  // 筛选（新增：标签 + 搜索）
  filter: {
    type: 'all' | 'journal' | 'doc';
    tags: string[];           // ← 新增：标签筛选
    searchText: string;       // ← 新增：搜索文本
  };

  // 页面操作
  fetchPages: () => Promise<void>;
  addPage: (page: Omit<Page, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updatePage: (id: string, patch: Partial<Page>) => Promise<void>;
  deletePage: (id: string) => Promise<void>;

  // 内容操作
  loadPageContent: (id: string) => Promise<object[]>;
  savePageContent: (id: string, blocks: object[]) => Promise<void>;

  // 导航
  setCurrentPage: (id: string | null) => void;
  toggleExpand: (id: string) => void;

  // 搜索（原有保留）
  searchPages: (query: string) => Page[];

  // 筛选控制
  setFilter: (filter: Partial<PageStore['filter']>) => void;

  // 计算属性：提取所有标签（去重 + 按频率排序）
  getAllTags: () => Array<{ id: string; count: number }>;

  // ====== 日志编辑器（原 useJournalStore） ======
  loadJournalPage: (date: string) => Promise<void>;
  saveJournalPage: (date: string, blocks: object[]) => Promise<void>;
}

export const usePageStore = create<PageStore>((set, get) => ({
  pages: [],
  expandedIds: new Set(),
  currentPageId: null,
  currentJournalPage: null,
  filter: {
    type: 'all',
    tags: [],
    searchText: '',
  },

  fetchPages: withDbError(async () => {
    const pages = await db.pages.orderBy('createdAt').reverse().toArray();
    set({ pages });
  }),

  addPage: withDbError(async (page) => {
    const id = crypto.randomUUID();
    const now = Date.now();

    await db.pages.add({
      ...page,
      id,
      createdAt: now,
      updatedAt: now,
    });

    // 创建对应的内容记录
    if (page.type === 'journal') {
      await db.journalPageContents.add({ id, blocks: [] });
    } else {
      await db.docPageContents.add({ id, blocks: [] });
    }

    set(state => ({
      pages: [{ ...page, id, createdAt: now, updatedAt: now }, ...state.pages]
    }));

    return id;
  }),

  updatePage: withDbError(async (id, patch) => {
    await db.pages.update(id, { ...patch, updatedAt: Date.now() });
    set(state => ({
      pages: state.pages.map(p => p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p),
    }));
  }),

  deletePage: withDbError(async (id) => {
    const page = await db.pages.get(id);
    if (!page) return;

    // 删除内容
    if (page.type === 'journal') {
      await db.journalPageContents.delete(id);
    } else {
      await db.docPageContents.delete(id);
    }

    // 删除页面元数据
    await db.pages.delete(id);

    // 更新子页面的 parentId 为 null
    const children = await db.pages.where('parentId').equals(id).toArray();
    for (const child of children) {
      await db.pages.update(child.id, { parentId: null, updatedAt: Date.now() });
    }

    set(state => ({
      pages: state.pages
        .filter(p => p.id !== id)
        .map(p => p.parentId === id ? { ...p, parentId: null } : p),
    }));
  }),

  loadPageContent: async (id) => {
    const page = await db.pages.get(id);
    if (!page) return [];

    if (page.type === 'journal') {
      const content = await db.journalPageContents.get(id);
      return content?.blocks || [];
    } else {
      const content = await db.docPageContents.get(id);
      return content?.blocks || [];
    }
  },

  savePageContent: withDbError(async (id, blocks) => {
    const page = await db.pages.get(id);
    if (!page) return;

    if (page.type === 'journal') {
      await db.journalPageContents.update(id, { blocks });
    } else {
      await db.docPageContents.update(id, { blocks });
    }

    await db.pages.update(id, { updatedAt: Date.now() });
  }),

  setCurrentPage: (id) => set({ currentPageId: id }),

  toggleExpand: (id) => {
    set(state => {
      const newExpanded = new Set(state.expandedIds);
      if (newExpanded.has(id)) {
        newExpanded.delete(id);
      } else {
        newExpanded.add(id);
      }

      // 持久化到 localStorage
      localStorage.setItem('expandedPages', JSON.stringify([...newExpanded]));

      return { expandedIds: newExpanded };
    });
  },

  // 筛选控制
  setFilter: (filter) => set(state => ({
    filter: { ...state.filter, ...filter }
  })),

  // 计算属性：提取所有标签（去重 + 按频率排序）
  getAllTags: () => {
    const { pages } = get();
    const tagCounts: Record<string, number> = {};

    // 遍历所有页面，统计每个 tagId 出现的次数
    pages.forEach(page => {
      page.tags?.forEach((tagId: string) => {
        tagCounts[tagId] = (tagCounts[tagId] || 0) + 1;
      });
    });

    // 转为数组并按频率降序排序（高频标签在前）
    return Object.entries(tagCounts)
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count);
  },

  // 搜索（原有保留）
  searchPages: (query) => {
    const { pages } = get();
    const trimmedQuery = query.trim().toLowerCase();
    if (!trimmedQuery) return [];

    // 分词：支持空格分隔多个关键词
    const keywords = trimmedQuery.split(/\s+/).filter(Boolean);

    return pages.filter(p => {
      const titleLower = p.title.toLowerCase();

      // 任意一个关键词匹配即可
      return keywords.some(keyword => {
        // 标题包含关键词
        if (titleLower.includes(keyword)) return true;
        // 日期包含关键词
        if (p.date && p.date.includes(keyword)) return true;

        return false;
      });
    });
  },

  // ====== 日志编辑器（原 useJournalStore） ======

  loadJournalPage: async (date) => {
    const page = await db.pages.where('date').equals(date).first() as Page | undefined;

    if (page) {
      const content = await db.journalPageContents.get(page.id);
      set({
        currentJournalPage: {
          id: page.id,
          date: page.date!,
          blocks: content?.blocks || [],
          createdAt: page.createdAt,
          updatedAt: page.updatedAt,
        }
      });
    } else {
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
        currentJournalPage: {
          id,
          date,
          blocks: [],
          createdAt: now,
          updatedAt: now,
        }
      });
    }
  },

  saveJournalPage: async (date, blocks) => {
    const page = await db.pages.where('date').equals(date).first() as Page | undefined;

    if (page) {
      await db.journalPageContents.update(page.id, { blocks });
      await db.pages.update(page.id, { updatedAt: Date.now() });

      set(state => state.currentJournalPage?.date === date
        ? { currentJournalPage: { ...state.currentJournalPage!, blocks, updatedAt: Date.now() } }
        : state
      );
    }
  },
}));

// 初始化时从 localStorage 恢复展开状态
const savedExpanded = localStorage.getItem('expandedPages');
if (savedExpanded) {
  try {
    const expandedArray = JSON.parse(savedExpanded);
    usePageStore.setState({ expandedIds: new Set(expandedArray) });
  } catch (e) {
    // ignore
  }
}
