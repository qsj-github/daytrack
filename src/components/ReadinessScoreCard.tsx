import { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { RefreshCw, Lightbulb, Target, BookOpen, Wrench, TrendingUp } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { ReadinessScore } from '@/services/statsService';

interface ReadinessScoreCardProps {
  score: ReadinessScore;
  onRefresh?: () => void;
}

/* ---- 等级配置 ---- */
const LEVEL_CONFIG: Record<
  ReadinessScore['level'],
  { label: string; color: string; bg: string; ring: string }
> = {
  ready:      { label: '已就绪',   color: 'var(--color-success)', bg: 'bg-emerald-50 dark:bg-emerald-950/30', ring: 'text-emerald-600 dark:text-emerald-400' },
  good:       { label: '基础良好', color: 'var(--color-link-blue)', bg: 'bg-blue-50 dark:bg-blue-950/30',     ring: 'text-blue-600 dark:text-blue-400' },
  basic:      { label: '需加强',   color: 'var(--color-warning)', bg: 'bg-amber-50 dark:bg-amber-950/30',    ring: 'text-amber-600 dark:text-amber-400' },
  'not-ready':{ label: '未就绪',   color: 'var(--color-error)',   bg: 'bg-red-50 dark:bg-red-950/30',        ring: 'text-red-600 dark:text-red-400' },
};

/* ---- 维度配置 ---- */
const DIMENSIONS: { key: keyof Pick<ReadinessScore, 'accuracy' | 'chapterCoverage' | 'weaknessRepair' | 'mockExamTrend'>; label: string; icon: React.ElementType }[] = [
  { key: 'accuracy',        label: '正确率', icon: Target },
  { key: 'chapterCoverage', label: '章节覆盖', icon: BookOpen },
  { key: 'weaknessRepair',  label: '补弱进度', icon: Wrench },
  { key: 'mockExamTrend',   label: '模考趋势', icon: TrendingUp },
];

/* ---- SVG 环形进度 ---- */
function RingProgress({ value, color, size = 140 }: { value: number; color: string; size?: number }) {
  const r = (size - 16) / 2;          // stroke-width=8, 留 8px 边距
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (value / 100) * circumference;

  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke="var(--color-hairline-soft)" strokeWidth="8" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={color} strokeWidth="8" strokeLinecap="round"
        strokeDasharray={circumference} strokeDashoffset={offset}
        className="transition-all duration-700 ease-out" />
    </svg>
  );
}

/* ---- 维度进度条 ---- */
function DimensionBar({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ElementType; color: string }) {
  return (
    <div className="flex items-center gap-3">
      <Icon size={16} className="shrink-0" style={{ color: 'var(--color-steel)' }} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <span className="text-caption" style={{ color: 'var(--color-ink)' }}>{label}</span>
          <span className="text-caption-bold tabular-nums" style={{ color }}>{value}</span>
        </div>
        <div className="h-1.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${value}%`, backgroundColor: color }} />
        </div>
      </div>
    </div>
  );
}

/* ---- Recharts 自定义 Tooltip ---- */
interface TooltipPayloadItem {
  dataKey: string;
  value: number;
  color: string;
}
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayloadItem[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg px-3 py-2 text-caption shadow-lg"
      style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}>
      <p className="mb-1" style={{ color: 'var(--color-ink)' }}>{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.dataKey}: <span className="font-medium tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

/* ==================== 主组件 ==================== */
export function ReadinessScoreCard({ score, onRefresh }: ReadinessScoreCardProps) {
  const levelCfg = LEVEL_CONFIG[score.level];

  // 各科柱状图数据
  const subjectData = useMemo(
    () => Object.entries(score.subjectScores).map(([name, value]) => ({ name, 分数: value })),
    [score.subjectScores],
  );

  // 维度条颜色跟随分数
  const dimColor = (v: number) =>
    v >= 80 ? 'var(--color-success)' :
    v >= 60 ? 'var(--color-link-blue)' :
    v >= 40 ? 'var(--color-warning)' :
              'var(--color-error)';

  return (
    <div className="card-base !p-5 space-y-6">
      {/* ---- 头部：标题 + 刷新 ---- */}
      <div className="flex items-center justify-between">
        <h3 className="text-body-lg-medium" style={{ color: 'var(--color-ink)' }}>备考掌握度</h3>
        {onRefresh && (
          <button onClick={onRefresh}
            className="p-1.5 rounded-lg transition-colors hover:opacity-80"
            style={{ color: 'var(--color-steel)' }}
            aria-label="刷新评分">
            <RefreshCw size={16} />
          </button>
        )}
      </div>

      {/* ---- 环形进度 + 等级 ---- */}
      <div className="flex flex-col items-center gap-3">
        <div className="relative" style={{ width: 140, height: 140 }}>
          <RingProgress value={score.overall} color={levelCfg.color} />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-h1 tabular-nums" style={{ color: 'var(--color-ink)' }}>{score.overall}</span>
            <span className={cn('text-caption-bold', levelCfg.ring)}>{levelCfg.label}</span>
          </div>
        </div>
      </div>

      {/* ---- 维度明细 ---- */}
      <div className="space-y-3">
        {DIMENSIONS.map(d => (
          <DimensionBar key={d.key} label={d.label} value={score[d.key]} icon={d.icon} color={dimColor(score[d.key])} />
        ))}
      </div>

      {/* ---- 各科分数 ---- */}
      {subjectData.length > 0 && (
        <div>
          <h4 className="text-body-sm-medium mb-3" style={{ color: 'var(--color-ink)' }}>各科分数</h4>
          <ResponsiveContainer width="100%" height={Math.max(160, subjectData.length * 40)}>
            <BarChart data={subjectData} layout="vertical" barSize={14} margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} width={80} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--color-hairline-soft)' }} />
              <Bar dataKey="分数" fill={levelCfg.color} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ---- 改进建议 ---- */}
      {score.suggestions.length > 0 && (
        <div>
          <h4 className="text-body-sm-medium mb-2" style={{ color: 'var(--color-ink)' }}>改进建议</h4>
          <ul className="space-y-2">
            {score.suggestions.map((s, i) => (
              <li key={i} className="flex items-start gap-2">
                <Lightbulb size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--color-warning)' }} />
                <span className="text-caption" style={{ color: 'var(--color-ink-secondary)' }}>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
