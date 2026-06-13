/**
 * Dashboard 总览页 — 玻璃拟态风格
 * 今日数据 + 连续签到 + 热力图 + 弱势科目 + 趋势折线
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { getStudySummary, getDailyStats, getSubjectStats, getHeatmapData, calcReadinessScore, getHourlyDistribution, getWeekdayDistribution, getWeeklyTrend, getAccuracyByDifficulty, type StudySummary, type DayStat, type SubjectStat, type HeatmapDay, type ReadinessScore } from '@/services/statsService';
import { ActivityHeatmap } from '@/components/charts/ActivityHeatmap';
import { TrendLineChart } from '@/components/charts/TrendLineChart';
import { StudyRhythmChart } from '@/components/charts/StudyRhythmChart';
import { WeekdayChart } from '@/components/charts/WeekdayChart';
import { cn } from '@/utils/cn';
import { db } from '@/lib/db';
import type { PracticeRecord } from '@/types';
import { getQuestionById } from '@/data/questions';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import {
  Zap, Target, Flame, BookOpen, TrendingUp, Award,
  ChevronRight, BarChart3, Clock, Calendar, AlertTriangle,
  Sparkles, Lightbulb, CheckCircle2, Brain,
} from 'lucide-react';

/* ==================== Glass Card ==================== */

function GlassCard({ children, className, style, delay = 0 }: {
  children: React.ReactNode; className?: string; style?: React.CSSProperties; delay?: number;
}) {
  return (
    <div
      className={cn(
        'animate-fade-in-up relative overflow-hidden rounded-2xl',
        'bg-white/60 dark:bg-white/[0.06] backdrop-blur-xl',
        'border border-white/40 dark:border-white/[0.08]',
        'shadow-[0_4px_24px_rgba(0,0,0,0.04)]',
        'hover:shadow-[0_8px_32px_rgba(0,0,0,0.08)]',
        'transition-shadow duration-300',
        className,
      )}
      style={{ ...style, animationDelay: `${delay}ms`, animationFillMode: 'both' }}
    >
      {children}
    </div>
  );
}

/* ==================== Dashboard ==================== */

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
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--color-primary)] to-purple-500 flex items-center justify-center">
          <BookOpen size={28} className="text-white" />
        </div>
        <p className="text-sm" style={{ color: 'var(--color-steel)' }}>请先登录查看学习数据</p>
      </div>
    );
  }

  if (isLoading) return <DashboardSkeleton />;

  const todayCount = summary?.todayCount ?? 0;
  const todayGoal = 30;
  const goalProgress = Math.min(todayCount / todayGoal, 1);

  const greetingTime = new Date().getHours();
  const greeting =
    greetingTime < 6 ? '夜深了' :
    greetingTime < 12 ? '早上好' :
    greetingTime < 18 ? '下午好' : '晚上好';

  // 各科正确率 → BarChart 数据
  const barData = subjectStats.map(s => ({
    subject: s.subject,
    accuracy: Math.round(s.accuracy * 100),
    total: s.total,
  }));

  // 颜色列表
  const barColors = ['#a78bfa', '#34d399', '#f472b6', '#fb923c', '#60a5fa', '#facc15', '#f87171', '#2dd4bf'];

  // 建议
  const tips: { icon: React.ReactNode; color: string; text: string }[] = [];
  if (readiness && readiness.overall < 70) {
    tips.push({ icon: <AlertTriangle size={14} />, color: 'text-amber-500', text: '备考就绪度偏低，建议增加每日练习量' });
  }
  const weakSubjects = summary?.weakSubjects ?? [];
  if (weakSubjects.length > 0) {
    tips.push({ icon: <Target size={14} />, color: 'text-rose-500', text: `${weakSubjects[0].subject} 正确率仅 ${Math.round(weakSubjects[0].accuracy * 100)}%，需要重点突破` });
  }
  if (readiness?.suggestions?.length) {
    tips.push({ icon: <Lightbulb size={14} />, color: 'text-blue-500', text: readiness.suggestions[0] });
  }
  if (currentStreak >= 3) {
    tips.push({ icon: <Flame size={14} />, color: 'text-orange-500', text: `已连续签到 ${currentStreak} 天，继续保持！` });
  }
  if (tips.length === 0) {
    tips.push({ icon: <CheckCircle2 size={14} />, color: 'text-emerald-500', text: '状态不错，继续保持每天练习' });
  }

  return (
    <div className="p-6 space-y-5 pb-8">
      {/* ── 问候 ── */}
      <div className="animate-fade-in-up" style={{ animationFillMode: 'both' }}>
        <h1 className="text-xl font-bold" style={{ color: 'var(--color-ink)' }}>
          {greeting}，{currentUser?.nickname || '同学'} 👋
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--color-steel)' }}>
          今日学习数据与整体进度
        </p>
      </div>

      {/* ── 主区域：左 2/3 + 右 1/3 ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* ======== 左侧 ======== */}
        <div className="lg:col-span-2 space-y-5">

          {/* 2×2 统计卡片 */}
          <div className="grid grid-cols-2 gap-4">
            <GlassCard delay={0} className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-purple-500/10">
                  <BookOpen size={20} className="text-purple-500" />
                </div>
              </div>
              <div className="text-sm mb-1" style={{ color: 'var(--color-steel)' }}>今日答题</div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-purple-600">{todayCount}</span>
                <span className="text-sm" style={{ color: 'var(--color-stone)' }}>题</span>
              </div>
            </GlassCard>

            <GlassCard delay={60} className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-emerald-500/10">
                  <Award size={20} className="text-emerald-500" />
                </div>
              </div>
              <div className="text-sm mb-1" style={{ color: 'var(--color-steel)' }}>今日正确率</div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-emerald-600">
                  {Math.round((summary?.todayAccuracy ?? 0) * 100)}
                </span>
                <span className="text-sm" style={{ color: 'var(--color-stone)' }}>%</span>
              </div>
            </GlassCard>

            <GlassCard delay={120} className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-pink-500/10">
                  <Flame size={20} className="text-pink-500" />
                </div>
              </div>
              <div className="text-sm mb-1" style={{ color: 'var(--color-steel)' }}>连续签到</div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-pink-600">{currentStreak}</span>
                <span className="text-sm" style={{ color: 'var(--color-stone)' }}>天</span>
              </div>
            </GlassCard>

            <GlassCard delay={180} className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-orange-500/10">
                  <TrendingUp size={20} className="text-orange-500" />
                </div>
              </div>
              <div className="text-sm mb-1" style={{ color: 'var(--color-steel)' }}>总正确率</div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-orange-600">
                  {Math.round((summary?.overallAccuracy ?? 0) * 100)}
                </span>
                <span className="text-sm" style={{ color: 'var(--color-stone)' }}>%</span>
              </div>
            </GlassCard>
          </div>

          {/* 今日目标进度 */}
          <GlassCard delay={240} className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Target size={15} className="text-[var(--color-primary)]" />
                <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>今日目标</span>
              </div>
              <span className="text-xs font-medium" style={{ color: 'var(--color-primary)' }}>
                {todayCount} / {todayGoal} 题
              </span>
            </div>
            <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
              <div
                className="h-full rounded-full transition-all duration-1000 ease-out"
                style={{
                  width: `${goalProgress * 100}%`,
                  background: 'linear-gradient(90deg, var(--color-primary), #a78bfa)',
                  animationFillMode: 'both',
                }}
              />
            </div>
            {goalProgress >= 1 && (
              <div className="flex items-center gap-1.5 mt-2">
                <Sparkles size={14} className="text-amber-500" />
                <span className="text-xs font-medium text-amber-600">今日目标已完成！</span>
              </div>
            )}
          </GlassCard>

          {/* 备考就绪度 */}
          {readiness && (() => {
            const dims = [
              { label: '正确率', value: readiness.accuracy },
              { label: '章节覆盖', value: readiness.chapterCoverage },
              { label: '补弱进度', value: readiness.weaknessRepair },
              { label: '模考趋势', value: readiness.mockExamTrend },
            ];
            return (
              <GlassCard delay={300} className="p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Brain size={15} className="text-[var(--color-primary)]" />
                  <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>备考就绪度</span>
                  <span className="ml-auto text-2xl font-bold text-[var(--color-primary)]">{readiness.overall}</span>
                  <span className="text-xs" style={{ color: 'var(--color-stone)' }}>/ 100</span>
                </div>
                <div className="flex items-center gap-6">
                  <div className="flex-shrink-0">
                    <RingProgress value={readiness.overall} size={100} strokeWidth={10} />
                  </div>
                  <div className="flex-1 space-y-2">
                    {dims.map(d => (
                      <div key={d.label}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span style={{ color: 'var(--color-ink)' }}>{d.label}</span>
                          <span className="tabular-nums" style={{ color: 'var(--color-steel)' }}>{d.value}%</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-700"
                            style={{
                              width: `${d.value}%`,
                              backgroundColor: 'var(--color-primary)',
                              opacity: 0.7 + (d.value / 100) * 0.3,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </GlassCard>
            );
          })()}

          {/* 各科正确率 - Recharts BarChart */}
          {barData.length > 0 && (
            <GlassCard delay={360} className="p-5">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 size={15} className="text-[var(--color-primary)]" />
                <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>各科正确率</span>
              </div>
              <ResponsiveContainer width="100%" height={Math.max(barData.length * 40, 160)}>
                <BarChart data={barData} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--color-stone)' }} axisLine={false} tickLine={false} />
                  <YAxis dataKey="subject" type="category" width={80} tick={{ fontSize: 12, fill: 'var(--color-ink)' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontSize: 12 }}
                    formatter={(v: number) => [`${v}%`, '正确率']}
                    labelFormatter={(l: string) => `科目: ${l}`}
                  />
                  <Bar dataKey="accuracy" radius={[0, 6, 6, 0]} barSize={20}>
                    {barData.map((_, i) => (
                      <Cell key={i} fill={barColors[i % barColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </GlassCard>
          )}

          {/* 热力图 */}
          <GlassCard delay={420} className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <Calendar size={15} className="text-[var(--color-primary)]" />
              <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>过去一年的学习轨迹</span>
            </div>
            <ActivityHeatmap data={heatmapData} />
          </GlassCard>

          {/* 学习深度分析 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <GlassCard delay={480} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Clock size={15} className="text-[var(--color-primary)]" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>学习节奏</span>
              </div>
              <StudyRhythmChart data={hourlyData} />
            </GlassCard>

            <GlassCard delay={520} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Calendar size={15} className="text-[var(--color-primary)]" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>每周规律</span>
              </div>
              <WeekdayChart data={weekdayData} />
            </GlassCard>

            <GlassCard delay={560} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp size={15} className="text-[var(--color-primary)]" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>近 12 周趋势</span>
              </div>
              <TrendLineChart data={weeklyTrend} xKey="week" yKey="count" height={140} />
            </GlassCard>

            <GlassCard delay={600} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 size={15} className="text-[var(--color-primary)]" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>按难度正确率</span>
              </div>
              <DifficultyBars data={difficultyStats} />
            </GlassCard>
          </div>

          {/* 最近做题 */}
          {recentRecords.length > 0 && (
            <GlassCard delay={640} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <BookOpen size={15} className="text-[var(--color-primary)]" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>最近做题</span>
              </div>
              <div className="space-y-1">
                {recentRecords.map((r, i) => {
                  const q = getQuestionById(r.questionId);
                  const timeStr = new Date(r.answeredAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                  return (
                    <div
                      key={r.id}
                      className="flex items-center gap-3 py-2 px-3 rounded-lg transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                      style={{ animationDelay: `${i * 40}ms` }}
                    >
                      <span className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                        r.isCorrect
                          ? 'bg-gradient-to-br from-emerald-400 to-green-500 text-white'
                          : 'bg-gradient-to-br from-rose-400 to-red-500 text-white'
                      )}>
                        {r.isCorrect ? '✓' : '✗'}
                      </span>
                      <span className="text-sm truncate flex-1" style={{ color: 'var(--color-ink)' }}>
                        {q?.question?.slice(0, 50) || r.questionId}
                      </span>
                      <span className="text-xs flex-shrink-0 tabular-nums" style={{ color: 'var(--color-stone)' }}>{timeStr}</span>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          )}

          {/* 弱势科目 */}
          {weakSubjects.length > 0 && (
            <GlassCard delay={680} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle size={15} className="text-amber-500" />
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>需要加强的科目</span>
              </div>
              <div className="space-y-3">
                {weakSubjects.map(s => (
                  <div key={s.subject} className="flex items-center gap-3">
                    <span className="text-sm w-24 truncate font-medium" style={{ color: 'var(--color-ink)' }}>{s.subject}</span>
                    <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-400 to-orange-400 transition-all duration-700"
                        style={{ width: `${Math.round(s.accuracy * 100)}%` }}
                      />
                    </div>
                    <span className="text-xs tabular-nums w-20 text-right" style={{ color: 'var(--color-steel)' }}>
                      {Math.round(s.accuracy * 100)}% ({s.total}题)
                    </span>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>

        {/* ======== 右侧 ======== */}
        <div className="space-y-5">
          {/* 快速入口 */}
          <GlassCard delay={100} className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <Zap size={15} className="text-[var(--color-primary)]" />
              <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>快速入口</span>
            </div>
            <div className="space-y-2.5">
              <QuickEntryBtn emoji="⚡" label="专项突破" sub="攻克薄弱环节" color="purple" onClick={() => navigate('/breakthrough')} />
              <QuickEntryBtn emoji="🎯" label="模拟考试" sub="实战模拟演练" color="sky" onClick={() => navigate('/mock-exam')} />
              <QuickEntryBtn emoji="📝" label="错题本" sub="回顾易错题目" color="amber" onClick={() => navigate('/wrong-note-summary')} />
              <QuickEntryBtn emoji="📖" label="刷题练习" sub="日常练习模式" color="green" onClick={() => navigate('/practice')} />
            </div>
          </GlassCard>

          {/* 近 14 天趋势 */}
          <GlassCard delay={200} className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <TrendingUp size={15} className="text-[var(--color-primary)]" />
              <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>近 14 天答题趋势</span>
            </div>
            <TrendLineChart data={dailyStats} xKey="date" yKey="count" height={120} />
          </GlassCard>

          {/* 学习建议 */}
          <GlassCard delay={300} className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <Lightbulb size={15} className="text-amber-500" />
              <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>学习建议</span>
            </div>
            <div className="space-y-3">
              {tips.map((t, i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 p-3 rounded-xl bg-white/50 dark:bg-white/[0.04] border border-white/30 dark:border-white/[0.06] hover:bg-white/70 dark:hover:bg-white/[0.07] transition-colors cursor-default"
                >
                  <span className={cn('flex-shrink-0 mt-0.5', t.color)}>{t.icon}</span>
                  <span className="text-sm leading-relaxed" style={{ color: 'var(--color-charcoal)' }}>{t.text}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

/* ==================== 子组件 ==================== */

/** SVG 环形进度 */
function RingProgress({ value, size = 80, strokeWidth = 8 }: {
  value: number; size?: number; strokeWidth?: number;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;

  return (
    <svg width={size} height={size} className="transform -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-hairline)" strokeWidth={strokeWidth} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke="var(--color-primary)" strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 1.2s ease-out' }}
      />
    </svg>
  );
}

/** 快速入口按钮 — hover 右滑 + 图标变色 */
function QuickEntryBtn({ emoji, label, sub, color, onClick }: {
  emoji: string; label: string; sub: string; color: string; onClick: () => void;
}) {
  const colorMap: Record<string, { bg: string; hover: string; text: string; iconHover: string }> = {
    purple: { bg: 'bg-purple-50/80 dark:bg-purple-950/30', hover: 'hover:bg-purple-100/80 dark:hover:bg-purple-950/50', text: 'text-purple-700 dark:text-purple-300', iconHover: 'group-hover:text-purple-500' },
    sky:    { bg: 'bg-sky-50/80 dark:bg-sky-950/30',       hover: 'hover:bg-sky-100/80 dark:hover:bg-sky-950/50',       text: 'text-sky-700 dark:text-sky-300',       iconHover: 'group-hover:text-sky-500' },
    amber:  { bg: 'bg-amber-50/80 dark:bg-amber-950/30',    hover: 'hover:bg-amber-100/80 dark:hover:bg-amber-950/50',    text: 'text-amber-700 dark:text-amber-300',   iconHover: 'group-hover:text-amber-500' },
    green:  { bg: 'bg-emerald-50/80 dark:bg-emerald-950/30', hover: 'hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50', text: 'text-emerald-700 dark:text-emerald-300', iconHover: 'group-hover:text-emerald-500' },
  };
  const c = colorMap[color] ?? colorMap.purple;

  return (
    <button
      onClick={onClick}
      className={cn(
        'group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all duration-200',
        'hover:translate-x-1 active:scale-[0.99]',
        c.bg, c.hover,
      )}
    >
      <span className={cn('text-lg transition-colors duration-200', c.iconHover)}>{emoji}</span>
      <div className="flex-1 min-w-0">
        <div className={cn('text-sm font-medium', c.text)}>{label}</div>
        <div className="text-[11px]" style={{ color: 'var(--color-stone)' }}>{sub}</div>
      </div>
      <ChevronRight size={14} className={cn('flex-shrink-0 opacity-40 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-70', c.iconHover)} />
    </button>
  );
}

/** 骨架屏 */
function DashboardSkeleton() {
  return (
    <div className="p-6 space-y-5 animate-pulse">
      <div className="space-y-2">
        <div className="h-6 w-40 rounded-lg" style={{ backgroundColor: 'var(--color-hairline)' }} />
        <div className="h-4 w-56 rounded-lg" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl p-5 space-y-3" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
                <div className="h-10 w-10 rounded-xl" style={{ backgroundColor: 'var(--color-hairline)' }} />
                <div className="h-3 w-16 rounded" style={{ backgroundColor: 'var(--color-hairline)' }} />
                <div className="h-7 w-12 rounded" style={{ backgroundColor: 'var(--color-hairline)' }} />
              </div>
            ))}
          </div>
          <div className="rounded-2xl p-5 h-16" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
          <div className="rounded-2xl p-5 h-48" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
        </div>
        <div className="space-y-5">
          <div className="rounded-2xl p-5 h-48" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
          <div className="rounded-2xl p-5 h-32" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
        </div>
      </div>
    </div>
  );
}

/** 难度正确率条形图 */
function DifficultyBars({ data }: { data: Array<{ level: string; count: number; correct: number; rate: number }> }) {
  const colorMap: Record<string, string> = {
    '简单': 'from-emerald-400 to-green-500',
    '中等': 'from-amber-400 to-yellow-500',
    '困难': 'from-rose-400 to-red-500',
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
            <span className="font-medium" style={{ color: 'var(--color-ink)' }}>{d.level}</span>
            <span className="tabular-nums" style={{ color: 'var(--color-steel)' }}>
              {d.rate}% ({d.count}题)
            </span>
          </div>
          <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
            <div
              className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-700', colorMap[d.level] ?? 'from-gray-400 to-gray-500')}
              style={{ width: `${d.rate}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
