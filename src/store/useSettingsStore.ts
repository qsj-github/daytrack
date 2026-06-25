import { create } from 'zustand';
import { db } from '../lib/db';
import { type AppSettings } from '../types';
import { useAuthStore } from './useAuthStore';
import toast from 'react-hot-toast';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface SettingsState {
  settings: AppSettings | null;
  isLoading: boolean;

  fetchSettings: () => Promise<void>;
  updateSettings: (updates: Partial<AppSettings>) => Promise<void>;
}

function getDefaultSettings(): AppSettings {
  return {
    id: getUserId(),
    // BYOK 字段已移除，AI 调用改为后端编排
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  isLoading: false,

  fetchSettings: async () => {
    try {
      const userId = getUserId();
      const settings = await db.settings.get(userId);
      if (settings) {
        set({ settings });
      } else {
        const defaults = getDefaultSettings();
        await db.settings.add(defaults);
        set({ settings: defaults });
      }
    } catch (err) {
      toast.error('加载设置失败');
    }
  },

  updateSettings: async (updates) => {
    try {
      await db.settings.update(getUserId(), updates);
      await get().fetchSettings();
      toast.success('设置已保存');
    } catch (err) {
      toast.error('保存设置失败');
    }
  },
}));
