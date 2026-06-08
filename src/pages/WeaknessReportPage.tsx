import { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  Dna,
  Flame,
  Target,
  TrendingUp,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useNavigate } from 'react-router-dom';
import { db } from '@/lib/db';
import { cn } from '@/utils/cn';
import { ERROR_GENE_META, REPAIR_PHASE_META } from '@/constants/errorGene';
import type {
  ErrorGeneTag,
  ErrorGeneCategory,
  PracticeRecord,
  WeaknessPlan,
  RepairPhase,
} from '@/types';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function getDateKey(ts: number): string {
  return new Date(ts).toISOString().split('T')[0];
}

function getLastNDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().split('T')[0]);
  }
  return days;
}

function accuracyColor(rate: number): string {
  if (rate < 40) return 'var(--color-error)';
  if (rate < 70) return 'var(--color-warning)';
  return 'var(--color-success)';
}

/* ------------------------------------------------------------------ */
/*  Types                                                             */
/* ------------------------------------------------------------------ */

interface GeneDistItem {
  category: ErrorGeneCategory;
  count: number;
}

interface ChapterStat {
  chapter: string;
  total: number;
  correct: number;
  rate: number;
}

interface PhaseItem {
  phase: RepairPhase;
  count: number;
}

interface TrendPoint {
  date: string;
  rate: number | null;
  total: number;
}

/* ------------------------------------------------------------------ */
/*  Skeleton                                                          */
/* ------------------------------------------------------------------ */

function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={cn('rounded-lg animate-pulse', className)}
      style={{ backgroundColor: 'var(--color-hairline-soft)' }}
    />
  );
}

function CardSkeleton() {
  return (
    <div className="card-feature p-5 space-y-4">
      <SkeletonBlock className="h-5 w-32" />
      <div className="space-y-2">
        <SkeletonBlock className="h-8 w-full" />
        <SkeletonBlock className="h-8 w-4/5" />
        <SkeletonBlock className="h-8 w-3/5" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */

export default function WeaknessReportPage() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [geneDist, setGeneDist] = useState<GeneDistItem[]>([]);
  const [chapterStats, setChapterStats] = useState<ChapterStat[]>([]);
  const [phaseItems, setPhaseItems] = useState<PhaseItem[]>([]);
  const [trendData, setTrendData] = useState<TrendPoint[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      /* 1. Error gene distribution */
      const genes = (await db.errorGenes.toArray()) as ErrorGeneTag[];
      const geneMap = new Map<ErrorGeneCategory, number>();
      for (const g of genes) {
        geneMap.set(g.category, (geneMap.get(g.category) ?? 0) + 1);
      }
      const geneArr: GeneDistItem[] = Array.from(geneMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count);
      setGeneDist(geneArr);

      /* 2. Chapter stats */
      const records = (await db.practiceRecords.toArray()) as PracticeRecord[];
      const chapterMap = new Map<string, { total: number; correct: number }>();
      for (const r of records) {
        const key = r.chapter ?? '未分类';
        const entry = chapterMap.get(key) ?? { total: 0, correct: 0 };
        entry.total += 1;
        if (r.isCorrect) entry.correct += 1;
        chapterMap.set(key, entry);
      }
      const chapterArr: ChapterStat[] = Array.from(chapterMap.entries())
        .map(([chapter, { total, correct }]) => ({
          chapter,
          total,
          correct,
          rate: Math.round((correct / total) * 100),
        }))
        .sort((a, b) => a.rate - b.rate);
      setChapterStats(chapterArr);

      /* 3. Weakness plan phases */
      const plans = (await db.weakPlans.toArray()) as WeaknessPlan[];
      const phaseMap = new Map<RepairPhase, number>();
      for (const p of plans) {
        phaseMap.set(p.phase, (phaseMap.get(p.phase) ?? 0) + 1);
      }
      const phaseOrder: RepairPhase[] = [
        'detected',
        'learning',
        'practicing',
        'reviewing',
        'mastered',
      ];
      const phaseArr: PhaseItem[] = phaseOrder
        .map((phase) => ({ phase, count: phaseMap.get(phase) ?? 0 }))
        .filter((p) => p.count > 0);
      setPhaseItems(phaseArr);

      /* 4. 30-day trend */
      const last30 = getLastNDays(30);
      const trend: TrendPoint[] = last30.map((dateKey) => {
        const dayRecords = records.filter(
          (r) => getDateKey(r.answeredAt) === dateKey
        );
        const total = dayRecords.length;
        const correct = dayRecords.filter((r) => r.isCorrect).length;
        return {
          date: dateKey.slice(5),
          total,
          rate: total > 0 ? Math.round((correct / total) * 100) : null,
        };
      });
      setTrendData(trend);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalGenes = geneDist.reduce((s, g) => s + g.count, 0);
  const activePlans = phaseItems
    .filter((p) => p.phase !== 'mastered')
    .reduce((s, p) => s + p.count, 0);
  const masteredPlans =
    phaseItems.find((p) => p.phase === 'mastered')?.count ?? 0;

  /* ---------------------------------------------------------------- */
  /*  Render                                                          */
  /* ---------------------------------------------------------------- */

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              backgroundColor: 'var(--card-tint-rose)',
              color: 'var(--color-error)',
            }}
          >
            <Dna size={20} />
          </div>
          <div>
            <h1
              className="text-h2 font-semibold"
              style={{ color: 'var(--color-ink)' }}
            >
              薄弱点诊断
            </h1>
            <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>
              全面分析错误基因与薄弱章节
            </p>
          </div>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-caption transition-all hover:opacity-80"
          style={{
            backgroundColor: 'var(--color-hairline-soft)',
            color: 'var(--color-steel)',
          }}
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          刷新
        </button>
      </div>

      {/* Loading */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <>
          {/* Summary badges */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-feature" style={{ padding: '16px' }}>
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center mb-2"
                style={{
                  backgroundColor: 'var(--card-tint-rose)',
                  color: 'var(--color-error)',
                }}
              >
                <Dna size={14} />
              </div>
              <p
                className="text-h3"
                style={{ color: 'var(--color-ink)' }}
              >
                {totalGenes}
              </p>
              <p
                className="text-caption mt-0.5"
                style={{ color: 'var(--color-steel)' }}
              >
                错误基因总数
              </p>
            </div>

            <div className="card-feature" style={{ padding: '16px' }}>
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center mb-2"
                style={{
                  backgroundColor: 'var(--card-tint-yellow)',
                  color: 'var(--color-warning)',
                }}
              >
                <Flame size={14} />
              </div>
              <p
                className="text-h3"
                style={{ color: 'var(--color-ink)' }}
              >
                {chapterStats.filter((c) => c.rate < 40).length}
              </p>
              <p
                className="text-caption mt-0.5"
                style={{ color: 'var(--color-steel)' }}
              >
                高危章节
              </p>
            </div>

            <div className="card-feature" style={{ padding: '16px' }}>
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center mb-2"
                style={{
                  backgroundColor: 'var(--card-tint-sky)',
                  color: 'var(--color-link-blue)',
                }}
              >
                <Target size={14} />
              </div>
              <p
                className="text-h3"
                style={{ color: 'var(--color-ink)' }}
              >
                {activePlans}
              </p>
              <p
                className="text-caption mt-0.5"
                style={{ color: 'var(--color-steel)' }}
              >
                进行中计划
              </p>
            </div>

            <div className="card-feature" style={{ padding: '16px' }}>
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center mb-2"
                style={{
                  backgroundColor: 'var(--card-tint-mint)',
                  color: 'var(--color-success)',
                }}
              >
                <CheckCircle2 size={14} />
              </div>
              <p
                className="text-h3"
                style={{ color: 'var(--color-ink)' }}
              >
                {masteredPlans}
              </p>
              <p
                className="text-caption mt-0.5"
                style={{ color: 'var(--color-steel)' }}
              >
                已掌握
              </p>
            </div>
          </div>

          {/* Error Gene Distribution */}
          <div className="card-feature p-5">
            <h3
              className="text-body-sm-medium mb-4 flex items-center gap-2"
              style={{ color: 'var(--color-ink)' }}
            >
              <Dna
                size={14}
                style={{ color: 'var(--color-error)' }}
              />
              错误基因分布
            </h3>

            {geneDist.length > 0 ? (
              <div className="space-y-3">
                {geneDist.map((item) => {
                  const meta = ERROR_GENE_META[item.category];
                  const pct =
                    totalGenes > 0
                      ? Math.round((item.count / totalGenes) * 100)
                      : 0;
                  return (
                    <div key={item.category} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span
                          className="text-body-sm flex items-center gap-1.5"
                          style={{ color: 'var(--color-charcoal)' }}
                        >
                          <span>{meta?.icon}</span>
                          {meta?.label ?? item.category}
                        </span>
                        <span
                          className="text-caption tabular-nums"
                          style={{ color: 'var(--color-steel)' }}
                        >
                          {item.count} 次 ({pct}%)
                        </span>
                      </div>
                      <div
                        className="h-2 rounded-full overflow-hidden"
                        style={{
                          backgroundColor: 'var(--color-hairline-soft)',
                        }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor:
                              meta?.color === 'text-red-600'
                                ? '#e03131'
                                : meta?.color === 'text-orange-600'
                                  ? '#dd5b00'
                                  : meta?.color === 'text-yellow-600'
                                    ? '#dd5b00'
                                    : meta?.color === 'text-purple-600'
                                      ? '#7b3ff2'
                                      : meta?.color === 'text-sky-600'
                                        ? '#0075de'
                                        : meta?.color === 'text-teal-600'
                                          ? '#2a9d99'
                                          : meta?.color === 'text-rose-600'
                                            ? '#e03131'
                                            : meta?.color === 'text-indigo-600'
                                              ? '#5645d4'
                                              : meta?.color === 'text-amber-600'
                                                ? '#dd5b00'
                                                : '#7b3ff2',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={<Dna size={28} className="opacity-40" />}
                title="暂无错误基因数据"
                subtitle="完成 AI 错题分析后自动标记"
              />
            )}
          </div>

          {/* Chapter Weakness Heatmap */}
          <div className="card-feature p-5">
            <h3
              className="text-body-sm-medium mb-4 flex items-center gap-2"
              style={{ color: 'var(--color-ink)' }}
            >
              <Flame
                size={14}
                style={{ color: 'var(--color-warning)' }}
              />
              章节弱点热力图
            </h3>

            {chapterStats.length > 0 ? (
              <div className="space-y-2.5">
                {chapterStats.map((ch) => (
                  <div
                    key={ch.chapter}
                    className="flex items-center gap-3 group"
                  >
                    <span
                      className="text-body-sm w-28 truncate flex-shrink-0"
                      style={{ color: 'var(--color-charcoal)' }}
                      title={ch.chapter}
                    >
                      {ch.chapter}
                    </span>
                    <div className="flex-1 relative">
                      <div
                        className="h-3 rounded-full overflow-hidden"
                        style={{
                          backgroundColor: 'var(--color-hairline-soft)',
                        }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${ch.rate}%`,
                            backgroundColor: accuracyColor(ch.rate),
                          }}
                        />
                      </div>
                    </div>
                    <span
                      className="text-caption w-12 text-right tabular-nums"
                      style={{ color: 'var(--color-steel)' }}
                    >
                      {ch.total}题
                    </span>
                    <span
                      className="text-caption-bold w-12 text-right tabular-nums"
                      style={{ color: accuracyColor(ch.rate) }}
                    >
                      {ch.rate}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<BookOpen size={28} className="opacity-40" />}
                title="暂无章节数据"
                subtitle="开始刷题后自动生成"
              />
            )}
          </div>

          {/* Weakness Plan Overview */}
          <div className="card-feature p-5">
            <h3
              className="text-body-sm-medium mb-4 flex items-center gap-2"
              style={{ color: 'var(--color-ink)' }}
            >
              <Target
                size={14}
                style={{ color: 'var(--color-primary)' }}
              />
              补弱计划概览
            </h3>

            {phaseItems.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {phaseItems.map((item) => {
                  const meta = REPAIR_PHASE_META[item.phase];
                  return (
                    <button
                      key={item.phase}
                      onClick={() => navigate('/weakness')}
                      className="flex flex-col items-center gap-1.5 p-3 rounded-lg transition-all hover:scale-[1.03]"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                      }}
                    >
                      <span className="text-xl">{meta?.icon}</span>
                      <span
                        className="text-h3 tabular-nums"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {item.count}
                      </span>
                      <span
                        className="text-caption"
                        style={{ color: 'var(--color-steel)' }}
                      >
                        {meta?.label ?? item.phase}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={<Target size={28} className="opacity-40" />}
                title="暂无补弱计划"
                subtitle="错题分析后自动创建"
              />
            )}
          </div>

          {/* 30-Day Trend */}
          <div className="card-feature p-5">
            <h3
              className="text-body-sm-medium mb-4 flex items-center gap-2"
              style={{ color: 'var(--color-ink)' }}
            >
              <TrendingUp
                size={14}
                style={{ color: 'var(--color-success)' }}
              />
              近 30 天正确率趋势
            </h3>

            {trendData.some((d) => d.rate !== null) ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-hairline)"
                    />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      interval={4}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-canvas)',
                        border: '1px solid var(--color-hairline)',
                        borderRadius: '8px',
                        fontSize: '13px',
                      }}
                      formatter={(value: string | number, _name: string) => [
                        `${value}%`,
                        '正确率',
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="rate"
                      stroke="var(--color-primary)"
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      activeDot={{
                        r: 4,
                        fill: 'var(--color-primary)',
                        stroke: 'var(--color-canvas)',
                        strokeWidth: 2,
                      }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<TrendingUp size={28} className="opacity-40" />}
                title="暂无趋势数据"
                subtitle="连续刷题后查看趋势变化"
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty State                                                       */
/* ------------------------------------------------------------------ */

function EmptyState({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center py-10"
      style={{ color: 'var(--color-steel)' }}
    >
      {icon}
      <p className="text-body-sm mt-2">{title}</p>
      <p className="text-caption mt-1">{subtitle}</p>
    </div>
  );
}
