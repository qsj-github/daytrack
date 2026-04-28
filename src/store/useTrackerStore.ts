import { create } from 'zustand';
import { type TrackerSession, type SiteCategory, type SiteCategoryType } from '../types';
import toast from 'react-hot-toast';

interface TrackerState {
  sessions: TrackerSession[];
  siteCategories: SiteCategory[];
  isExtensionConnected: boolean;
  extensionId: string | null;

  setExtensionConnected: (connected: boolean, extensionId?: string) => void;
  receiveSessionData: (sessions: TrackerSession[]) => void;
  fetchSiteCategories: () => Promise<void>;
  addSiteCategory: (domain: string, category: SiteCategoryType) => Promise<void>;
  removeSiteCategory: (id: number) => Promise<void>;
  getCategoryForDomain: (domain: string) => SiteCategoryType | null;
  getTodayTotalMinutes: () => number;
}

export const useTrackerStore = create<TrackerState>((set, get) => ({
  sessions: [],
  siteCategories: [],
  isExtensionConnected: false,
  extensionId: null,

  setExtensionConnected: (connected, extensionId) => {
    set({ isExtensionConnected: connected, extensionId: extensionId ?? null });
  },

  receiveSessionData: (sessions) => {
    set((state) => ({
      sessions: [...state.sessions, ...sessions].slice(-1000),
    }));
  },

  fetchSiteCategories: async () => {
    try {
      const categories = await (await import('../lib/db')).db.siteCategories.toArray();
      set({ siteCategories: categories });
    } catch (err) {
      toast.error('加载站点分类失败');
    }
  },

  addSiteCategory: async (domain, category) => {
    try {
      const { db } = await import('../lib/db');
      await db.siteCategories.add({ domain, category });
      await get().fetchSiteCategories();
    } catch (err) {
      toast.error('添加站点分类失败');
    }
  },

  removeSiteCategory: async (id) => {
    try {
      const { db } = await import('../lib/db');
      await db.siteCategories.delete(id);
      await get().fetchSiteCategories();
    } catch (err) {
      toast.error('删除站点分类失败');
    }
  },

  getCategoryForDomain: (domain) => {
    const cat = get().siteCategories.find((c) => c.domain === domain);
    return cat?.category ?? null;
  },

  getTodayTotalMinutes: () => {
    const today = new Date().toISOString().split('T')[0];
    const todaySeconds = get().sessions
      .filter((s) => new Date(s.timestamp).toISOString().split('T')[0] === today && !s.isIdle)
      .reduce((sum, s) => sum + s.duration, 0);
    return Math.round(todaySeconds / 60);
  },
}));
