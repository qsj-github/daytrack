/**
 * 统计聚合服务
 * 从 Dexie 实时聚合各维度数据，供 Dashboard/Stats 页面消费
 */
import { db } from '@/lib/db';
import type { PracticeRecord, CheckinDay } from '@/types';

/** 每日统计 */
export interface DayStat {
  date: string;        // YYYY-MM-DD
  count: number;
  correct: number;
  accuracy: number;    // 0-1
}

/** 科目统计 */
export interface SubjectStat {
  subject: string;
  total: number;
  correct: number;
  accuracy: number;
}

/** 热力图数据（最近 N 天） */
export interface HeatmapDay {
  date: string;
  count: number;       // 0-4 级别
}

/** 学习摘要（dashboard 用） */
export interface StudySummary {
  totalQuestions: number;
  totalCorrect: number;
  overallAccuracy: number;
  todayCount: number;
  todayCorrect: number;
  todayAccuracy: number;
  weekCount: number;
  currentStreak: number;
  maxStreak: number;
  weakSubjects: SubjectStat[];
  recentDaily: DayStat[];
}

/**
 * 获取最近 N 天每日答题统计
 */
export async function getDailyStats(userId: string, days: number = 30): Promise<DayStat[]> {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => r.answeredAt >= cutoff)
    .toArray();

  const byDate = new Map<string, { count: number; correct: number }>();
  for (const r of records) {
    const d = new Date(r.answeredAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const entry = byDate.get(key) ?? { count: 0, correct: 0 };
    entry.count++;
    if (r.isCorrect) entry.correct++;
    byDate.set(key, entry);
  }

  // 填充空日
  const result: DayStat[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const entry = byDate.get(key) ?? { count: 0, correct: 0 };
    result.push({
      date: key,
      count: entry.count,
      correct: entry.correct,
      accuracy: entry.count > 0 ? entry.correct / entry.count : 0,
    });
  }
  return result;
}

/**
 * 获取各科目答题统计
 */
export async function getSubjectStats(userId: string): Promise<SubjectStat[]> {
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  const bySubject = new Map<string, { total: number; correct: number }>();
  for (const r of records) {
    const entry = bySubject.get(r.subject) ?? { total: 0, correct: 0 };
    entry.total++;
    if (r.isCorrect) entry.correct++;
    bySubject.set(r.subject, entry);
  }

  return [...bySubject.entries()].map(([subject, s]) => ({
    subject,
    total: s.total,
    correct: s.correct,
    accuracy: s.total > 0 ? s.correct / s.total : 0,
  })).sort((a, b) => b.total - a.total);
}

/**
 * 获取热力图数据（GitHub 贡献风格）
 */
export async function getHeatmapData(userId: string, days: number = 180): Promise<HeatmapDay[]> {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => r.answeredAt >= cutoff)
    .toArray();

  const byDate = new Map<string, number>();
  for (const r of records) {
    const d = new Date(r.answeredAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    byDate.set(key, (byDate.get(key) ?? 0) + 1);
  }

  // 计算分级：0=无, 1=少, 2=中, 3=多, 4=很多
  const counts = [...byDate.values()].filter(c => c > 0);
  const max = counts.length > 0 ? Math.max(...counts) : 1;

  const result: HeatmapDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const count = byDate.get(key) ?? 0;
    const level = count === 0 ? 0 : count <= max * 0.25 ? 1 : count <= max * 0.5 ? 2 : count <= max * 0.75 ? 3 : 4;
    result.push({ date: key, count: level });
  }
  return result;
}

/**
 * 获取学习摘要（Dashboard 用）
 */
export async function getStudySummary(userId: string): Promise<StudySummary> {
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const allRecords = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  const totalQuestions = allRecords.length;
  const totalCorrect = allRecords.filter(r => r.isCorrect).length;
  const overallAccuracy = totalQuestions > 0 ? totalCorrect / totalQuestions : 0;

  const todayStart = new Date(todayStr).getTime();
  const todayRecords = allRecords.filter(r => r.answeredAt >= todayStart);
  const todayCount = todayRecords.length;
  const todayCorrect = todayRecords.filter(r => r.isCorrect).length;
  const todayAccuracy = todayCount > 0 ? todayCorrect / todayCount : 0;

  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekCount = allRecords.filter(r => r.answeredAt >= weekStart).length;

  // 签到数据
  const checkins = await db.checkins.where('userId').equals(userId).toArray();
  const checkinDates = checkins.map(c => c.date);

  // 连续签到计算
  const calcStreak = (dates: string[]): number => {
    if (dates.length === 0) return 0;
    const sorted = [...dates].sort().reverse();
    let streak = 0;
    let expected = new Date(todayStr);
    if (sorted[0] !== todayStr) expected.setDate(expected.getDate() - 1);
    for (const ds of sorted) {
      const exp = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, '0')}-${String(expected.getDate()).padStart(2, '0')}`;
      if (ds === exp) {
        streak++;
        expected.setDate(expected.getDate() - 1);
      } else break;
    }
    return streak;
  };

  const currentStreak = calcStreak(checkinDates);
  const maxStreak = Math.max(currentStreak, ...checkinDates.map((_, i) => calcStreak(checkinDates.slice(0, i + 1))));

  // 弱势科目（正确率最低，且至少做过 5 题）
  const subjectStats = await getSubjectStats(userId);
  const weakSubjects = subjectStats.filter(s => s.total >= 5).sort((a, b) => a.accuracy - b.accuracy).slice(0, 3);

  const recentDaily = await getDailyStats(userId, 7);

  return {
    totalQuestions,
    totalCorrect,
    overallAccuracy,
    todayCount,
    todayCorrect,
    todayAccuracy,
    weekCount,
    currentStreak,
    maxStreak,
    weakSubjects,
    recentDaily,
  };
}
