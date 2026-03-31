import { create } from 'zustand'
import { ActivityRecord, CategoryType } from '../types'
import { db } from '../lib/db'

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
  stats: {
    totalMinutes: 0,
    categoryBreakdown: {
      study: 0,
      work: 0,
      entertainment: 0,
      exercise: 0,
      rest: 0,
      other: 0,
    },
  },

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
        
      // 计算统计数据
      let totalMinutes = 0;
      const categoryBreakdown: Record<CategoryType, number> = {
        study: 0,
        work: 0,
        entertainment: 0,
        exercise: 0,
        rest: 0,
        other: 0,
      };

      records.forEach(record => {
        if (record.endTime) {
          const duration = Math.floor((new Date(record.endTime).getTime() - new Date(record.startTime).getTime()) / 60000);
          totalMinutes += duration;
          categoryBreakdown[record.category] += duration;
        }
      });
        
      set({ activities: records, stats: { totalMinutes, categoryBreakdown } });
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
    
    // 计算新增加的时长
    const duration = Math.floor((new Date(completedActivity.endTime!).getTime() - new Date(completedActivity.startTime).getTime()) / 60000);

    set((state) => ({
      activities: [{ ...completedActivity, id }, ...state.activities],
      currentActivity: null,
      stats: {
        totalMinutes: state.stats.totalMinutes + duration,
        categoryBreakdown: {
          ...state.stats.categoryBreakdown,
          [completedActivity.category]: state.stats.categoryBreakdown[completedActivity.category] + duration,
        }
      }
    }));
    
    localStorage.removeItem('daytrack_active_task');
  },
}))
