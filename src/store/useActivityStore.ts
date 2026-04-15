import { create } from 'zustand'
import { ActivityRecord, CategoryType } from '../types'
import { db } from '../lib/db'
import { calculateStats, createEmptyStats } from '../utils/statsUtils'

interface ActivityState {
  activities: ActivityRecord[];
  currentActivity: ActivityRecord | null;
  isLoading: boolean;
  stats: {
    totalMinutes: number;
    categoryBreakdown: Record<CategoryType, number>;
  };
  
  // Actions
  fetchActivities: () => Promise<void>;
  startActivity: (category: CategoryType, description?: string) => Promise<void>;
  stopActivity: () => Promise<void>;
}

export const useActivityStore = create<ActivityState>((set, get) => ({
  activities: [],
  currentActivity: null,
  isLoading: false,
  stats: createEmptyStats(),

  fetchActivities: async () => {
    set({ isLoading: true });
    try {
      // 获取今天的所有记录
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const records = await db.activities
        .where('startTime')
        .aboveOrEqual(today)
        .reverse()
        .toArray();
        
      set({ activities: records, stats: calculateStats(records) });
    } finally {
      set({ isLoading: false });
    }
  },

  startActivity: async (category, description) => {
    const newActivity: ActivityRecord = {
      category,
      description,
      startTime: new Date(),
    };
    
    // 如果已经有正在运行的，先停止它
    if (get().currentActivity) {
      await get().stopActivity();
    }
    
    set({ currentActivity: newActivity });
    // 保存到本地存储（或者简单的内存，直到结束才存入 DB）
    localStorage.setItem('daytrack_active_task', JSON.stringify(newActivity));
  },

  stopActivity: async () => {
    const { currentActivity } = get();
    if (!currentActivity) return;

    const completedActivity: ActivityRecord = {
      ...currentActivity,
      endTime: new Date(),
    };

    // 保存到 Dexie DB
    const id = await db.activities.add(completedActivity);
    
    set((state) => ({
      activities: [{ ...completedActivity, id }, ...state.activities],
      currentActivity: null,
      stats: calculateStats([{ ...completedActivity, id }, ...state.activities]),
    }));
    
    localStorage.removeItem('daytrack_active_task');
  },
}))
