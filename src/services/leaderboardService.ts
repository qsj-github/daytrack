/**
 * 排行榜服务
 * 模拟数据 + 用户真实排名，本地计算
 */
import { db } from '@/lib/db';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  nickname: string;
  avatar: string;
  value: number;
  isCurrentUser: boolean;
}

export type LeaderboardDimension = 'questions' | 'accuracy' | 'streak';

/** 模拟用户名池 */
const SIM_NAMES = [
  '考研战士', '数据结构冲冲冲', '计组不挂科', '操作系统之神',
  '网络原理达人', '408必过', '每日百题', '算法小王子',
  '王道考研er', '满分选手', '刷题机器', '知识图谱大师',
  '错题终结者', '三轮复习王', '考研加油鸭', '今天也刷题了',
];

const SIM_AVATARS = ['📚', '🎯', '🔥', '💪', '🧠', '📖', '✏️', '🏆', '⭐', '🎓', '💡', '🌟', '🎮', '🚀', '📝', '🏅'];

/** 生成本周种子（周一同步重置） */
function weekSeed(): number {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  return Math.floor(monday.getTime() / 1000);
}

/** 简单伪随机（基于种子） */
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

/** 获取模拟用户数据 */
function getSimulatedEntries(dimension: LeaderboardDimension, _userId: string): LeaderboardEntry[] {
  const rand = seededRandom(weekSeed());

  const entries: LeaderboardEntry[] = SIM_NAMES.map((name, i) => {
    let value: number;
    switch (dimension) {
      case 'questions':
        value = Math.floor(rand() * 300) + 20;
        break;
      case 'accuracy':
        value = Math.round((rand() * 0.4 + 0.6) * 1000) / 10; // 60%-100%
        break;
      case 'streak':
        value = Math.floor(rand() * 30) + 1;
        break;
    }
    return {
      rank: 0,
      userId: `sim-${i}`,
      nickname: name,
      avatar: SIM_AVATARS[i % SIM_AVATARS.length],
      value,
      isCurrentUser: false,
    };
  });

  return entries;
}

/** 获取当前用户真实数据 */
async function getUserRealValue(userId: string, dimension: LeaderboardDimension): Promise<number> {
  switch (dimension) {
    case 'questions': {
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
      weekStart.setHours(0, 0, 0, 0);
      const count = await db.practiceRecords
        .where('userId').equals(userId)
        .filter((r) => r.answeredAt >= weekStart.getTime())
        .count();
      return count;
    }
    case 'accuracy': {
      const records = await db.practiceRecords.where('userId').equals(userId).toArray();
      if (records.length === 0) return 0;
      const correct = records.filter((r) => r.isCorrect).length;
      return Math.round((correct / records.length) * 1000) / 10;
    }
    case 'streak': {
      const checkins = await db.checkins.where('userId').equals(userId).reverse().sortBy('date');
      if (checkins.length === 0) return 0;
      let streak = 0;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const checkDate = new Date(today);
      for (const c of checkins) {
        const dateStr = checkDate.toISOString().slice(0, 10);
        if (c.date === dateStr) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    }
  }
}

/** 获取排行榜（含当前用户排名） */
export async function getLeaderboard(
  userId: string,
  dimension: LeaderboardDimension,
  limit: number = 20
): Promise<LeaderboardEntry[]> {
  const [simulated, userValue] = await Promise.all([
    getSimulatedEntries(dimension, userId),
    getUserRealValue(userId, dimension),
  ]);

  // 插入当前用户
  const userEntry: LeaderboardEntry = {
    rank: 0,
    userId,
    nickname: '我',
    avatar: '🧑‍💻',
    value: userValue,
    isCurrentUser: true,
  };

  const all = [...simulated, userEntry];

  // 排序：questions/streak 降序，accuracy 降序
  all.sort((a, b) => b.value - a.value);

  // 分配排名
  all.forEach((entry, i) => {
    entry.rank = i + 1;
  });

  return all.slice(0, limit);
}

/** 获取当前用户排名 */
export async function getUserRank(
  userId: string,
  dimension: LeaderboardDimension
): Promise<{ rank: number; total: number }> {
  const entries = await getLeaderboard(userId, dimension, 100);
  const userEntry = entries.find((e) => e.isCurrentUser);
  return {
    rank: userEntry?.rank ?? entries.length + 1,
    total: entries.length,
  };
}
