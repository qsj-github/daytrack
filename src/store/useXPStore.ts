import { create } from 'zustand';
import { db } from '../lib/db';
import { type XPRecord, type XPSource, type UserProfile } from '../types';
import { useAuthStore } from './useAuthStore';
import toast from 'react-hot-toast';

const LEVEL_XP_BASE = 100;

function levelUpXp(level: number): number {
  return Math.floor(LEVEL_XP_BASE * Math.pow(level, 1.5));
}

function calcLevel(totalXP: number): number {
  let level = 1;
  while (levelUpXp(level + 1) <= totalXP && level < 50) {
    level++;
  }
  return level;
}

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface XPState {
  profile: UserProfile | null;
  records: XPRecord[];
  isLoading: boolean;

  fetchProfile: () => Promise<void>;
  fetchRecords: () => Promise<void>;
  addXP: (source: XPSource, amount: number, description: string) => Promise<void>;
  updateMembership: (membership: 'free' | 'pro') => Promise<void>;
  getLevel: () => number;
  getXPProgress: () => { current: number; required: number; percentage: number };
  getTodayXP: () => number;
  updateStreak: () => Promise<void>;
  awardStudyTimeXP: (minutes: number) => Promise<void>;
}

export const useXPStore = create<XPState>((set, get) => ({
  profile: null,
  records: [],
  isLoading: false,

  fetchProfile: async () => {
    try {
      const userId = getUserId();
      const profile = await db.userProfile.get(userId);
      if (profile) {
        set({ profile });
      } else {
        const defaultProfile: UserProfile = {
          id: userId,
          totalXP: 0,
          currentLevel: 1,
          streakDays: 0,
          lastStudyDate: '',
          membership: 'free',
        };
        await db.userProfile.add(defaultProfile);
        set({ profile: defaultProfile });
      }
    } catch (err) {
      toast.error('加载用户信息失败');
    }
  },

  fetchRecords: async () => {
    try {
      const records = await db.xpRecords.orderBy('earnedAt').reverse().limit(100).toArray();
      set({ records });
    } catch (err) {
      toast.error('加载经验记录失败');
    }
  },

  addXP: async (source, amount, description) => {
    try {
      const profile = get().profile;
      if (!profile) return;

      const newTotal = profile.totalXP + amount;
      const newLevel = calcLevel(newTotal);

      await db.userProfile.update(getUserId(), {
        totalXP: newTotal,
        currentLevel: newLevel,
      });

      await db.xpRecords.add({
        source,
        amount,
        earnedAt: Date.now(),
        description,
      });

      await get().fetchProfile();
      await get().fetchRecords();

      if (newLevel > profile.currentLevel) {
        toast.success(`升级了！你现在是 Lv.${newLevel}`);
      }
    } catch (err) {
      toast.error('添加经验失败');
    }
  },

  updateMembership: async (membership) => {
    try {
      await db.userProfile.update(getUserId(), { membership });
      await get().fetchProfile();
      toast.success(membership === 'pro' ? '🎉 已升级为 Pro 会员！' : '已切换为免费用户');
    } catch (err) {
      toast.error('更新会员状态失败');
    }
  },

  getLevel: () => {
    return get().profile?.currentLevel ?? 1;
  },

  getXPProgress: () => {
    const profile = get().profile;
    if (!profile) return { current: 0, required: levelUpXp(1), percentage: 0 };

    const currentLevel = profile.currentLevel;
    const currentLevelXp = levelUpXp(currentLevel);
    const nextLevelXp = levelUpXp(currentLevel + 1);
    const xpInLevel = profile.totalXP - currentLevelXp;
    const required = nextLevelXp - currentLevelXp;
    const percentage = required > 0 ? Math.min((xpInLevel / required) * 100, 100) : 100;

    return { current: xpInLevel, required, percentage };
  },

  getTodayXP: () => {
    const today = new Date().toISOString().split('T')[0];
    return get().records
      .filter((r) => new Date(r.earnedAt).toISOString().split('T')[0] === today)
      .reduce((sum, r) => sum + r.amount, 0);
  },

  updateStreak: async () => {
    try {
      const profile = get().profile;
      if (!profile) return;

      const today = new Date().toISOString().split('T')[0];
      if (profile.lastStudyDate === today) return;

      const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      const newStreak = profile.lastStudyDate === yesterday ? profile.streakDays + 1 : 1;

      await db.userProfile.update(getUserId(), {
        lastStudyDate: today,
        streakDays: newStreak,
      });

      await get().fetchProfile();
    } catch (err) {
      toast.error('更新连续学习天数失败');
    }
  },

  awardStudyTimeXP: async (minutes) => {
    try {
      const profile = get().profile;
      if (!profile || minutes <= 0) return;

      const today = new Date().toISOString().split('T')[0];

      // 每日首次学习奖励（+10 XP）
      if (profile.lastStudyDate !== today) {
        await get().addXP('daily-bonus', 10, '每日首次学习');
      }

      // 学习时间奖励（每分钟 +2 XP）
      const xpAmount = minutes * 2;
      await get().addXP('study-time', xpAmount, `学习 ${minutes} 分钟`);

      // 更新连续学习天数
      await get().updateStreak();

      // 连续学习 7 天奖励（+100 XP，一次性）
      const updatedProfile = get().profile;
      if (updatedProfile && updatedProfile.streakDays === 7) {
        const hasStreakBonus = get().records.some(
          (r) => r.source === 'streak-bonus' && new Date(r.earnedAt).toISOString().split('T')[0] === today
        );
        if (!hasStreakBonus) {
          await get().addXP('streak-bonus', 100, '连续学习 7 天');
        }
      }
    } catch (err) {
      toast.error('发放学习经验失败');
    }
  },
}));
