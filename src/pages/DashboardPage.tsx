/**
 * Dashboard 总览页
 * 今日数据 + 连续签到 + 热力图 + 弱势科目 + 趋势折线
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { getStudySummary, getDailyStats, getSubjectStats, getHeatmapData, calcReadinessScore, getHourlyDistribution, getWeekdayDistribution, getWeeklyTrend, getAccuracyByDifficulty, type StudySummary, type DayStat, type SubjectStat, type HeatmapDay, type ReadinessScore } from '@/services/statsService';
import { ReadinessScoreCard } from '@/components/ReadinessScoreCard';
import { StreakBadge } from '@/components/common/StreakBadge';
import { CheckinCalendar } from '@/components/checkin/CheckinCalendar';
import { ActivityHeatmap } from '@/components/charts/ActivityHeatmap';
import { TrendLineChart } from '@/components/charts/TrendLineChart';
import { StudyRhythmChart } from '@/components/charts/StudyRhythmChart';
import { WeekdayChart } from '@/components/charts/WeekdayChart';
import { cn } from '@/utils/cn';
import { db } from '@/lib/db';
import type { PracticeRecord } from '@/types';
import { getQuestionById } from '@/data/questions';

export default function DashboardPage() {
  const { currentUser } = useAuthStore();
  const { currentStreak, maxStreak, loadCheckins } = useCheckinStore();
  const navigate = useNavigate();
  const userId = currentUser?.id ?? '';

  const [summary, setSummary] = useState<StudySummary | null>(null);
  const [dailyStats, setDailyStats] = useState<DayStat[]>([]);
  const [subjectStats, setSubjectStats] = useState<SubjectStat[]>([]);
  const [heatmapData, setHeatmapData] = useState<HeatmapDay[]>([]);
  const [readiness, setReadiness] = useState<ReadinessScore | null>(null);
  const [recentRecords, setRecentRecords] = useState<PracticeRecord[]>([]);
  const [hourlyData, setHourlyData] = useState<number[]>(new Array(24).fill(0));
  const [weekdayData, setWeekdayData] = useState<number[]>(new Array(7).fill(0));
  const [weeklyTrend, setWeeklyTrend] = useState<Array<{ week: string; count: number; correct: number; rate: number }>>([]);
  const [difficultyStats, setDifficultyStats] = useState<Array<{ level: string; count: number; correct: number; rate: number }>>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    setIsLoading(true);
    Promise.all([
      getStudySummary(userId),
      getDailyStats(userId, 14),
      getSubjectStats(userId),
      getHeatmapData(userId, 365),
      loadCheckins(userId),
      calcReadinessScore(userId),
      db.practiceRecords.where('userId').equals(userId).reverse().sortBy('answeredAt').then(rs => rs.slice(0, 8)),
      getHourlyDistribution(userId),
      getWeekdayDistribution(userId),
      getWeeklyTrend(userId),
      getAccuracyByDifficulty(userId),
    ]).then(([s, d, sub, h, , r, recent, hourly, weekday, weekly, diff]) => {
      setSummary(s);
      setRecentRecords(recent as PracticeRecord[]);
      setDailyStats(d);
      setSubjectStats(sub);
      setHeatmapData(h);
      setReadiness(r);
      setHourlyData(hourly);
      setWeekdayData(weekday);
      setWeeklyTrend(weekly);
      setDifficultyStats(diff);
      setIsLoading(false);
    }).catch(() => setIsLoading(false));
  }, [userId, loadCheckins]);

  if (!userId) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-gray-400">
        请先登录
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div>
        <h1 className="text-2xl font-bold">学习总览</h1>
        <p className="text-sm text-gray-500 mt-1">今日学习数据与整体进度</p>
      </div>

      {/* 今日概览卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="今日答题" value={summary?.todayCount ?? 0} suffix="题" color="sky" />
        <StatCard label="今日正确率" value={Math.round((summary?.todayAccuracy ?? 0) * 100)} suffix="%" color="green" />
        <StatCard label="本周答题" value={summary?.weekCount ?? 0} suffix="题" color="purple" />
        <StatCard label="总正确率" value={Math.round((summary?.overallAccuracy ?? 0) * 100)} suffix="%" color="amber" />
      </div>

      {/* 备考就绪度 + 快速入口 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          {readiness && <ReadinessScoreCard score={readiness} />}
        </div>
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4 flex flex-col gap-3">
          <h3 className="text-sm font-medium">快速入口</h3>
          <button
            onClick={() => navigate('/breakthrough')}
            className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-left transition-colors bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/20 dark:hover:bg-purple-900/30 text-purple-700 dark:text-purple-300"
          >
            ⚡ 专项突破
          </button>
          <button
            onClick={() => navigate('/mock-exam')}
            className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-left transition-colors bg-sky-50 hover:bg-sky-100 dark:bg-sky-900/20 dark:hover:bg-sky-900/30 text-sky-700 dark:text-sky-300"
          >
            🎯 模拟考试
          </button>
          <button
            onClick={() => navigate('/wrong-note-summary')}
            className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-left transition-colors bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/30 text-amber-700 dark:text-amber-300"
          >
            📝 错题本
          </button>
          <button
            onClick={() => navigate('/practice')}
            className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-left transition-colors bg-green-50 hover:bg-green-100 dark:bg-green-900/20 dark:hover:bg-green-900/30 text-green-700 dark:text-green-300"
          >
            📖 刷题练习
          </button>
        </div>
      </div>

      {/* 连续签到 + 日历 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <StreakBadge currentStreak={currentStreak} maxStreak={maxStreak} />
          {/* 趋势折线 */}
          <div className="mt-4 bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
            <h3 className="text-sm font-medium mb-3">近 14 天答题趋势</h3>
            <TrendLineChart data={dailyStats} xKey="date" yKey="count" height={120} />
          </div>
        </div>
        <CheckinCalendar />
      </div>

      {/* 学习深度分析 */}
      <div>
        <h2
          className="text-sm font-semibold mb-3"
          style={{ color: 'var(--color-ink)' }}
        >
          学习深度分析
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 过去一年的学习轨迹 */}
          <div
            className="md:col-span-2 rounded-xl border p-5"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}
          >
            <h3
              className="text-xs font-semibold mb-3"
              style={{ color: 'var(--color-ink)' }}
            >
              过去一年的学习轨迹
            </h3>
            <ActivityHeatmap data={heatmapData} />
          </div>

          {/* 学习节奏 */}
          <div
            className="rounded-xl border p-5"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}
          >
            <h3
              className="text-xs font-semibold mb-3"
              style={{ color: 'var(--color-ink)' }}
            >
              学习节奏
            </h3>
            {isLoading ? (
              <SkeletonRows rows={8} />
            ) : (
              <StudyRhythmChart data={hourlyData} />
            )}
          </div>

          {/* 每周规律 */}
          <div
            className="rounded-xl border p-5"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}
          >
            <h3
              className="text-xs font-semibold mb-3"
              style={{ color: 'var(--color-ink)' }}
            >
              每周规律
            </h3>
            {isLoading ? (
              <SkeletonRows rows={7} />
            ) : (
              <WeekdayChart data={weekdayData} />
            )}
          </div>

          {/* 每周趋势 */}
          <div
            className="rounded-xl border p-5"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}
          >
            <h3
              className="text-xs font-semibold mb-3"
              style={{ color: 'var(--color-ink)' }}
            >
              近 12 周趋势
            </h3>
            {isLoading ? (
              <SkeletonRows rows={4} />
            ) : (
              <TrendLineChart data={weeklyTrend} xKey="week" yKey="count" height={160} />
            )}
          </div>

          {/* 按难度正确率 */}
          <div
            className="rounded-xl border p-5"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}
          >
            <h3
              className="text-xs font-semibold mb-3"
              style={{ color: 'var(--color-ink)' }}
            >
              按难度正确率
            </h3>
            {isLoading ? (
              <SkeletonRows rows={3} />
            ) : (
              <DifficultyBars data={difficultyStats} />
            )}
          </div>
        </div>
      </div>

      {/* 最近做题 */}
      {recentRecords.length > 0 && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
          <h3 className="text-sm font-medium mb-3">最近做题</h3>
          <div className="space-y-2">
            {recentRecords.map(r => {
              const q = getQuestionById(r.questionId);
              const timeStr = new Date(r.answeredAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
              return (
                <div key={r.id} className="flex items-center gap-3 py-1.5">
                  <span className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                    r.isCorrect
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                      : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  )}>
                    {r.isCorrect ? '✓' : '✗'}
                  </span>
                  <span className="text-sm truncate flex-1" style={{ color: 'var(--color-ink)' }}>
                    {q?.question?.slice(0, 50) || r.questionId}
                  </span>
                  <span className="text-xs flex-shrink-0" style={{ color: 'var(--color-steel)' }}>{timeStr}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 弱势科目 */}
      {summary?.weakSubjects && summary.weakSubjects.length > 0 && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
          <h3 className="text-sm font-medium mb-3">⚠️ 需要加强的科目</h3>
          <div className="space-y-2">
            {summary.weakSubjects.map(s => (
              <div key={s.subject} className="flex items-center gap-3">
                <span className="text-sm w-24 truncate">{s.subject}</span>
                <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-400 to-orange-400 rounded-full transition-all"
                    style={{ width: `${Math.round(s.accuracy * 100)}%` }}
                  />
                </div>
                <span className="text-xs text-gray-500 w-16 text-right">
                  {Math.round(s.accuracy * 100)}% ({s.total}题)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 各科正确率 */}
      {subjectStats.length > 0 && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
          <h3 className="text-sm font-medium mb-3">各科正确率</h3>
          <div className="space-y-2">
            {subjectStats.map(s => (
              <div key={s.subject} className="flex items-center gap-3">
                <span className="text-sm w-24 truncate">{s.subject}</span>
                <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all',
                      s.accuracy >= 0.8 ? 'bg-green-500' : s.accuracy >= 0.6 ? 'bg-yellow-500' : 'bg-red-500',
                    )}
                    style={{ width: `${Math.round(s.accuracy * 100)}%` }}
                  />
                </div>
                <span className="text-xs text-gray-500 w-16 text-right">
                  {Math.round(s.accuracy * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 数据卡片 */
function StatCard({ label, value, suffix, color }: { label: string; value: number; suffix: string; color: string }) {
  const colorMap: Record<string, string> = {
    sky: 'text-sky-600 dark:text-sky-400',
    green: 'text-green-600 dark:text-green-400',
    purple: 'text-purple-600 dark:text-purple-400',
    amber: 'text-amber-600 dark:text-amber-400',
  };

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-3">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-baseline gap-1">
        <span className={cn('text-2xl font-bold', colorMap[color] ?? colorMap.sky)}>
          {value}
        </span>
        <span className="text-xs text-gray-400">{suffix}</span>
      </div>
    </div>
  );
}

/** 骨架屏行 */
function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-4 rounded animate-pulse"
          style={{ backgroundColor: 'var(--color-hairline)', width: `${70 + ((i * 7 + 13) % 30)}%` }}
        />
      ))}
    </div>
  );
}

/** 难度正确率条形图 */
function DifficultyBars({ data }: { data: Array<{ level: string; count: number; correct: number; rate: number }> }) {
  const maxRate = 100;
  const colorMap: Record<string, string> = {
    '简单': 'bg-green-500',
    '中等': 'bg-yellow-500',
    '困难': 'bg-red-500',
  };

  if (data.every(d => d.count === 0)) {
    return (
      <div className="flex items-center justify-center h-20" style={{ color: 'var(--color-steel)' }}>
        暂无数据
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {data.map(d => (
        <div key={d.level} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--color-ink)' }}>{d.level}</span>
            <span style={{ color: 'var(--color-steel)' }}>
              {d.rate}% ({d.count}题)
            </span>
          </div>
          <div
            className="h-3 rounded-sm overflow-hidden"
            style={{ backgroundColor: 'var(--color-hairline)' }}
          >
            <div
              className={cn('h-full rounded-sm transition-all duration-500', colorMap[d.level] ?? 'bg-gray-400')}
              style={{ width: `${(d.rate / maxRate) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
