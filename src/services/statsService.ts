/**
 * 统计聚合服务
 * 从 Dexie 实时聚合各维度数据，供 Dashboard/Stats 页面消费
 */
import { db } from '@/lib/db';
import { initQuestionBank, getAvailableChapters } from '@/data/questions';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import type { PracticeRecord } from '@/types';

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

/** 将 YYYY-MM-DD 解析为本地时区当日 0 点的 Date。
 *  new Date('YYYY-MM-DD') 会按 UTC 解析，在非 UTC 时区导致日期偏移一天。 */
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** 计算 ISO 周键（周一为一周起点，正确处理跨年边界），格式 YYYY-Wnn */
function isoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (date.getUTCDay() + 6) % 7; // 周一=0 ... 周日=6
  date.setUTCDate(date.getUTCDate() - dayNum + 3); // 对齐到本周周四
  const isoYear = date.getUTCFullYear();
  const dayOfYear = Math.floor((date.getTime() - Date.UTC(isoYear, 0, 1)) / 86400000) + 1;
  const week = Math.ceil(dayOfYear / 7);
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

/**
 * 获取最近 N 天每日答题统计
 */
export async function getDailyStats(userId: string, days = 30): Promise<DayStat[]> {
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
export async function getHeatmapData(userId: string, days = 180): Promise<HeatmapDay[]> {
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
export async function getStudySummary(userId: string, subject?: string): Promise<StudySummary> {
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  let allRecords = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  if (subject) {
    allRecords = allRecords.filter(r => r.subject === subject);
  }

  const totalQuestions = allRecords.length;
  const totalCorrect = allRecords.filter(r => r.isCorrect).length;
  const overallAccuracy = totalQuestions > 0 ? totalCorrect / totalQuestions : 0;

  const todayStart = parseLocalDate(todayStr).getTime();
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
    const expected = parseLocalDate(todayStr);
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
  // 历史最长连续签到：单次线性扫描（旧实现对每个前缀调用 calcStreak，既 O(n²) 又只能算出
  // "以今天/昨天结尾"的连续段，历史峰值永远等于 currentStreak）
  const maxStreak = (() => {
    const uniq = [...new Set(checkinDates)].sort();
    let best = 0;
    let run = 0;
    let prev: number | null = null;
    for (const ds of uniq) {
      const t = parseLocalDate(ds).getTime();
      run = prev !== null && t - prev === 24 * 60 * 60 * 1000 ? run + 1 : 1;
      prev = t;
      best = Math.max(best, run);
    }
    return Math.max(best, currentStreak);
  })();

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

// ==================== 学习深度分析 ====================

/**
 * 获取每小时答题分布（0-23 点）
 */
export async function getHourlyDistribution(userId: string): Promise<number[]> {
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  const hours = new Array(24).fill(0) as number[];
  for (const r of records) {
    const h = new Date(r.answeredAt).getHours();
    hours[h] = (hours[h] ?? 0) + 1;
  }
  return hours;
}

/**
 * 获取每周各天答题分布（周一=0 到 周日=6）
 */
export async function getWeekdayDistribution(userId: string): Promise<number[]> {
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  const days = new Array(7).fill(0) as number[];
  for (const r of records) {
    const dow = new Date(r.answeredAt).getDay(); // 0=Sun
    // 转换为 Mon=0 ... Sun=6
    const idx = dow === 0 ? 6 : dow - 1;
    days[idx] = (days[idx] ?? 0) + 1;
  }
  return days;
}

/**
 * 获取签到连续天数统计
 */
export async function getStreakData(userId: string): Promise<{ current: number; max: number; total: number; rate: number }> {
  const checkins = await db.checkins.where('userId').equals(userId).toArray();
  const dates = checkins.map(c => c.date).sort();

  if (dates.length === 0) {
    return { current: 0, max: 0, total: 0, rate: 0 };
  }

  // 当前连续天数（从今天或昨天往回数）
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const dateSet = new Set(dates);
  let current = 0;
  const cursor = parseLocalDate(todayStr);
  // 如果今天没签到，从昨天开始算
  if (!dateSet.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let counting = true;
  while (counting) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    if (dateSet.has(key)) {
      current++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      counting = false;
    }
  }

  // 最大连续天数
  const sortedUnique = [...new Set(dates)].sort();
  let max = 1;
  let streak = 1;
  for (let i = 1; i < sortedUnique.length; i++) {
    const prevStr = sortedUnique[i - 1];
    const currStr = sortedUnique[i];
    if (prevStr === undefined || currStr === undefined) continue;
    const prev = parseLocalDate(prevStr);
    const curr = parseLocalDate(currStr);
    const diff = (curr.getTime() - prev.getTime()) / (24 * 60 * 60 * 1000);
    if (diff === 1) {
      streak++;
      max = Math.max(max, streak);
    } else {
      streak = 1;
    }
  }
  if (sortedUnique.length === 0) max = 0;

  // 最近 30 天签到率
  const last30Start = parseLocalDate(todayStr);
  last30Start.setDate(last30Start.getDate() - 29);
  const last30StartStr = `${last30Start.getFullYear()}-${String(last30Start.getMonth() + 1).padStart(2, '0')}-${String(last30Start.getDate()).padStart(2, '0')}`;
  const last30Checkins = dates.filter(d => d >= last30StartStr).length;
  const rate = Math.round((last30Checkins / 30) * 100);

  return { current, max, total: dates.length, rate };
}

/**
 * 获取最近 12 周每周趋势
 */
export async function getWeeklyTrend(userId: string): Promise<{ week: string; count: number; correct: number; rate: number }[]> {
  const weeks = 12;
  const cutoff = Date.now() - weeks * 7 * 24 * 60 * 60 * 1000;
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => r.answeredAt >= cutoff)
    .toArray();

  // 按 ISO 周分组（周一为一周起点；旧公式在跨年边界会产生重复 key 或漏掉整周数据）
  const byWeek = new Map<string, { count: number; correct: number }>();
  for (const r of records) {
    const key = isoWeekKey(new Date(r.answeredAt));
    const entry = byWeek.get(key) ?? { count: 0, correct: 0 };
    entry.count++;
    if (r.isCorrect) entry.correct++;
    byWeek.set(key, entry);
  }

  // 生成最近 N 周的 key 列表（ISO 周严格 7 天对齐，回退 7 天必为上一周，key 不会重复/跳周）
  const result: { week: string; count: number; correct: number; rate: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 7 * 24 * 60 * 60 * 1000);
    const key = isoWeekKey(d);
    const entry = byWeek.get(key) ?? { count: 0, correct: 0 };
    result.push({
      week: key,
      count: entry.count,
      correct: entry.correct,
      rate: entry.count > 0 ? Math.round((entry.correct / entry.count) * 100) : 0,
    });
  }
  return result;
}

/**
 * 按难度级别统计正确率
 * 难度由答题次数推断：<3 次=简单，3-7 次=中等，>7 次=困难
 */
export async function getAccuracyByDifficulty(userId: string): Promise<{ level: string; count: number; correct: number; rate: number }[]> {
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .toArray();

  // 统计每题被做次数
  const questionCount = new Map<string, number>();
  for (const r of records) {
    questionCount.set(r.questionId, (questionCount.get(r.questionId) ?? 0) + 1);
  }

  const buckets: Record<string, { count: number; correct: number }> = {
    '简单': { count: 0, correct: 0 },
    '中等': { count: 0, correct: 0 },
    '困难': { count: 0, correct: 0 },
  };

  for (const r of records) {
    const times = questionCount.get(r.questionId) ?? 1;
    const level = times <= 3 ? '简单' : times <= 7 ? '中等' : '困难';
    const bucket = buckets[level];
    if (!bucket) continue;
    bucket.count++;
    if (r.isCorrect) bucket.correct++;
  }

  return Object.entries(buckets).map(([level, b]) => ({
    level,
    count: b.count,
    correct: b.correct,
    rate: b.count > 0 ? Math.round((b.correct / b.count) * 100) : 0,
  }));
}

// ==================== 掌握度评分 ====================

export interface ReadinessScore {
  overall: number;           // 0-100 综合分
  accuracy: number;          // 正确率维度 0-100
  chapterCoverage: number;   // 章节覆盖维度 0-100
  weaknessRepair: number;    // 补弱进度维度 0-100
  mockExamTrend: number;     // 模考趋势维度 0-100
  subjectScores: Record<string, number>; // 各科综合分
  level: 'not-ready' | 'basic' | 'good' | 'ready'; // 备考等级
  suggestions: string[];     // 改进建议
}

const DIMENSION_WEIGHTS = {
  accuracy: 0.4,
  chapterCoverage: 0.3,
  weaknessRepair: 0.2,
  mockExamTrend: 0.1,
} as const;

const SUGGESTION_MAP: Record<keyof typeof DIMENSION_WEIGHTS, string> = {
  accuracy: '正确率偏低，建议放慢节奏、重点回顾错题涉及的知识点后再刷题',
  chapterCoverage: '章节覆盖不足，还有较多章节尚未练习，建议按章节逐步推进',
  weaknessRepair: '薄弱知识点修复进度较慢，建议在「补弱计划」中集中攻克高优先级项',
  mockExamTrend: '模考数据不足或成绩下滑，建议定期做模拟考试并关注分数走势',
};

function calcSubjectReadiness(
  records: PracticeRecord[],
  totalChapters: number,
  masteryAvg: number,
  mockScores: { date: number; accuracy: number }[],
): number {
  // 正确率
  const accuracy = records.length > 0
    ? records.filter(r => r.isCorrect).length / records.length * 100
    : 0;

  // 章节覆盖：已做题章节 / 总章节
  const practicedChapters = new Set(records.filter(r => r.chapter).map(r => r.chapter)).size;
  const chapterCoverage = totalChapters > 0
    ? (practicedChapters / totalChapters) * 100
    : 0;

  // 补弱进度
  const weaknessRepair = masteryAvg;

  // 模考趋势：最近 3 次 accuracy 均值
  const recent3 = mockScores.slice(-3);
  const mockExamTrend = recent3.length > 0
    ? recent3.reduce((s, m) => s + m.accuracy, 0) / recent3.length * 100
    : 0;

  return Math.round(
    accuracy * DIMENSION_WEIGHTS.accuracy +
    chapterCoverage * DIMENSION_WEIGHTS.chapterCoverage +
    weaknessRepair * DIMENSION_WEIGHTS.weaknessRepair +
    mockExamTrend * DIMENSION_WEIGHTS.mockExamTrend,
  );
}

export async function calcReadinessScore(userId: string): Promise<ReadinessScore> {
  // 确保题库已加载（getAvailableChapters 依赖内存缓存）
  await initQuestionBank();

  // 并行拉取三张表数据
  const [records, progresses, weakPlans] = await Promise.all([
    db.practiceRecords.where('userId').equals(userId).toArray(),
    db.subjectProgress.where('userId').equals(userId).toArray(),
    db.weakPlans.where('userId').equals(userId).toArray(),
  ]);

  const subjectIds = TEXTBOOK_SUBJECTS.map(s => s.id);

  // 预建索引
  const recordsBySubject = new Map<string, PracticeRecord[]>();
  for (const sid of subjectIds) recordsBySubject.set(sid, []);
  for (const r of records) {
    const arr = recordsBySubject.get(r.subject);
    if (arr) arr.push(r);
  }

  const progressBySubject = new Map<string, typeof progresses[number]>();
  for (const p of progresses) progressBySubject.set(p.subject, p);

  const plansBySubject = new Map<string, typeof weakPlans>();
  for (const sid of subjectIds) plansBySubject.set(sid, []);
  for (const wp of weakPlans) {
    const arr = plansBySubject.get(wp.subject);
    if (arr) arr.push(wp);
  }

  // --- 各维度全局计算 ---

  // 1. 正确率
  const totalCorrect = records.filter(r => r.isCorrect).length;
  const accuracy = records.length > 0
    ? Math.round((totalCorrect / records.length) * 100)
    : 0;

  // 2. 章节覆盖
  let totalChaptersAll = 0;
  let practicedChaptersAll = 0;
  for (const sid of subjectIds) {
    const chapters = getAvailableChapters(sid);
    totalChaptersAll += chapters.length;
    const subjRecords = recordsBySubject.get(sid) ?? [];
    const practiced = new Set(subjRecords.filter(r => r.chapter).map(r => r.chapter));
    practicedChaptersAll += practiced.size;
  }
  const chapterCoverage = totalChaptersAll > 0
    ? Math.round((practicedChaptersAll / totalChaptersAll) * 100)
    : 0;

  // 3. 补弱进度（所有 WeaknessPlan 的 mastery 均值）
  const allMastery = weakPlans.map(wp => wp.mastery);
  const weaknessRepair = allMastery.length > 0
    ? Math.round(allMastery.reduce((a, b) => a + b, 0) / allMastery.length)
    : 0;

  // 4. 模考趋势（最近 3 次全局 accuracy）
  const allMockScores = progresses.flatMap(p => p.mockExamScores ?? []);
  allMockScores.sort((a, b) => a.date - b.date);
  const recent3Mock = allMockScores.slice(-3);
  const mockExamTrend = recent3Mock.length > 0
    ? Math.round(recent3Mock.reduce((s, m) => s + m.accuracy, 0) / recent3Mock.length * 100)
    : 0;

  // 综合分
  const overall = Math.round(
    accuracy * DIMENSION_WEIGHTS.accuracy +
    chapterCoverage * DIMENSION_WEIGHTS.chapterCoverage +
    weaknessRepair * DIMENSION_WEIGHTS.weaknessRepair +
    mockExamTrend * DIMENSION_WEIGHTS.mockExamTrend,
  );

  // 备考等级
  const level: ReadinessScore['level'] =
    overall >= 80 ? 'ready' :
    overall >= 60 ? 'good' :
    overall >= 40 ? 'basic' : 'not-ready';

  // 各科综合分
  const subjectScores: Record<string, number> = {};
  for (const sid of subjectIds) {
    const subjRecords = recordsBySubject.get(sid) ?? [];
    const totalCh = getAvailableChapters(sid).length;
    const progress = progressBySubject.get(sid);
    const subjPlans = plansBySubject.get(sid) ?? [];
    const subjMasteryAvg = subjPlans.length > 0
      ? subjPlans.reduce((s, wp) => s + wp.mastery, 0) / subjPlans.length
      : 0;
    const subjMockScores = (progress?.mockExamScores ?? []).map(m => ({ date: m.date, accuracy: m.accuracy }));
    subjectScores[sid] = calcSubjectReadiness(subjRecords, totalCh, subjMasteryAvg, subjMockScores);
  }

  // 建议：取最弱的 2 个维度
  const dimensions: { key: keyof typeof DIMENSION_WEIGHTS; score: number }[] = [
    { key: 'accuracy', score: accuracy },
    { key: 'chapterCoverage', score: chapterCoverage },
    { key: 'weaknessRepair', score: weaknessRepair },
    { key: 'mockExamTrend', score: mockExamTrend },
  ];
  dimensions.sort((a, b) => a.score - b.score);
  const suggestions = dimensions.slice(0, 2).map(d => SUGGESTION_MAP[d.key]);

  return {
    overall,
    accuracy,
    chapterCoverage,
    weaknessRepair,
    mockExamTrend,
    subjectScores,
    level,
    suggestions,
  };
}
