/**
 * 签到日历 Store
 * 管理每日签到状态、连续签到天数
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db } from '@/lib/db';
import type { CheckinDay } from '@/types';
import { useAuthStore } from './useAuthStore';

interface CheckinState {
  checkins: Map<string, CheckinDay>;
  isLoading: boolean;
  currentStreak: number;
  maxStreak: number;

  // Actions
  loadCheckins: (userId: string) => Promise<void>;
  checkin: (userId: string) => Promise<void>;
  isCheckedInToday: () => boolean;
  getCheckinDays: () => string[];
  getCheckinDay: (date: string) => CheckinDay | undefined;
  getMonthCheckins: (year: number, month: number) => CheckinDay[];
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calcStreak(checkinDates: string[]): number {
  if (checkinDates.length === 0) return 0;
  const sorted = [...checkinDates].sort().reverse();
  const today = getTodayStr();
  // 从今天或昨天开始算连续
  let streak = 0;
  let expected = new Date(today);
  // 如果今天没签到，从昨天开始
  if (sorted[0] !== today) {
    expected.setDate(expected.getDate() - 1);
  }
  for (const dateStr of sorted) {
    const expectedStr = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, '0')}-${String(expected.getDate()).padStart(2, '0')}`;
    if (dateStr === expectedStr) {
      streak++;
      expected.setDate(expected.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export const useCheckinStore = create<CheckinState>()(
  persist(
    (set, get) => ({
      checkins: new Map(),
      isLoading: false,
      currentStreak: 0,
      maxStreak: 0,

      loadCheckins: async (userId: string) => {
        set({ isLoading: true });
        try {
          const records = await db.checkins.where('userId').equals(userId).toArray();
          const map = new Map<string, CheckinDay>();
          records.forEach(r => map.set(r.date, r));
          const dates = records.map(r => r.date);
          const currentStreak = calcStreak(dates);
          const maxStreak = Math.max(currentStreak, ...records.map((_, i) => calcStreak(dates.slice(0, i + 1))));
          set({ checkins: map, currentStreak, maxStreak, isLoading: false });
        } catch {
          set({ isLoading: false });
        }
      },

      checkin: async (userId: string) => {
        const today = getTodayStr();
        const existing = get().checkins.get(today);
        if (existing) return; // 已签到

        const record: CheckinDay = {
          id: `${userId}-${today}`,
          userId,
          date: today,
          timestamp: Date.now(),
          questionCount: 0,
          correctCount: 0,
        };

        await db.checkins.put(record);
        const newMap = new Map(get().checkins);
        newMap.set(today, record);
        const dates = [...newMap.keys()];
        const currentStreak = calcStreak(dates);
        set(state => ({
          checkins: newMap,
          currentStreak,
          maxStreak: Math.max(state.maxStreak, currentStreak),
        }));
      },

      isCheckedInToday: () => {
        return get().checkins.has(getTodayStr());
      },

      getCheckinDays: () => {
        return [...get().checkins.keys()];
      },

      getCheckinDay: (date: string) => {
        return get().checkins.get(date);
      },

      getMonthCheckins: (year: number, month: number) => {
        const prefix = `${year}-${String(month).padStart(2, '0')}`;
        return [...get().checkins.values()].filter(c => c.date.startsWith(prefix));
      },
    }),
    {
      name: 'daytrack-checkin',
      partialize: (state) => ({
        currentStreak: state.currentStreak,
        maxStreak: state.maxStreak,
      }),
    }
  )
);
