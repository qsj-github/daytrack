import { create } from 'zustand';
import { db } from '@/lib/db';
import { safeId } from '@/utils/uuid';
import type { FeatureLink } from '@/types';

interface FeatureLinkState {
  links: FeatureLink[];
  isLoading: boolean;

  /** 按 sourceType + sourceId 加载关联链接 */
  loadLinks: (sourceType: string, sourceId: string) => Promise<void>;
  /** 新增关联链接 */
  addLink: (link: Omit<FeatureLink, 'id' | 'createdAt'>) => Promise<void>;
  /** 删除关联链接 */
  removeLink: (linkId: string) => Promise<void>;
}

export const useFeatureLinkStore = create<FeatureLinkState>()((set) => ({
  links: [],
  isLoading: false,

  loadLinks: async (sourceType, sourceId) => {
    set({ isLoading: true });
    try {
      const result = await db.featureLinks
        .where('[sourceType+sourceId]')
        .equals([sourceType, sourceId])
        .toArray();
      set({ links: result });
    } catch {
      set({ links: [] });
    } finally {
      set({ isLoading: false });
    }
  },

  addLink: async (linkData) => {
    const link: FeatureLink = {
      ...linkData,
      id: safeId(),
      createdAt: Date.now(),
    };
    await db.featureLinks.add(link);
    set((state) => ({ links: [...state.links, link] }));
  },

  removeLink: async (linkId) => {
    await db.featureLinks.delete(linkId);
    set((state) => ({ links: state.links.filter((l) => l.id !== linkId) }));
  },
}));
