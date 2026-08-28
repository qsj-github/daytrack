import { useMemo } from 'react';
import { BarChart2, BookOpen, Brain, Target } from 'lucide-react';
import type { ErrorGeneCategory, ErrorGeneTag, PracticeRecord, WeaknessPlan } from '@/types';

// ==================== 常量 ====================

const ERROR_LABELS: Record<ErrorGeneCategory, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '知识混淆',
  'misreading': '审题不清',
  'careless': '粗心失误',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
  'knowledge-gap': '知识缺口',
  unknown: '未明确',
};

const PALETTE = [
  'var(--color-primary)',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f43f5e',
  '#6366f1',
  '#84cc16',
  '#d946ef',
];

const PHASE_STRATEGY: Record<string, string> = {
  detected: '建议先学习该知识点的基础概念',
  learning: '建议做针对性练习题巩固',
  practicing: '建议继续练习，关注连续正确次数',
  reviewing: '建议间隔复习，巩固记忆',
  mastered: '已掌握，保持复习即可',
};

// ==================== Props ====================

interface AnalysisDashboardProps {
  records: PracticeRecord[];
  genes: ErrorGeneTag[];
  plans: WeaknessPlan[];
  onPractice?: (planId: string) => void;
}

// ==================== 子组件: ChartSection ====================

interface ChartSectionProps {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}

function ChartSection({ icon, title, children }: ChartSectionProps) {
  return (
    <div className="card-base !p-4">
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <h3
          className="text-sm font-bold"
          style={{ color: 'var(--color-ink)' }}
        >
          {title}
        </h3>
      </div>
      {children}
    </div>
  );
}

// ==================== 子组件: SubjectDonut ====================

function SubjectDonut({ records }: { records: PracticeRecord[] }) {
  const { segments, total } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of records) {
      counts.set(r.subject, (counts.get(r.subject) ?? 0) + 1);
    }
    const total = records.length;
    let offset = 0;
    const segments = Array.from(counts.entries()).map(([subject, count], i) => {
      const pct = total > 0 ? count / total : 0;
      const dashArray = `${pct * 314.16} ${314.16 - pct * 314.16}`;
      const dashOffset = -offset * 314.16;
      offset += pct;
      return {
        subject,
        count,
        pct,
        dashArray,
        dashOffset,
        color: PALETTE[i % PALETTE.length],
      };
    });
    return { segments, total };
  }, [records]);

  if (total === 0) {
    return (
      <div className="flex items-center justify-center h-40" style={{ color: 'var(--color-steel)' }}>
        <span className="text-sm">暂无数据</span>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-center">
        <svg width="140" height="140" viewBox="0 0 120 120">
          {segments.map((seg) => (
            <circle
              key={seg.subject}
              cx="60"
              cy="60"
              r="50"
              fill="none"
              stroke={seg.color}
              strokeWidth="16"
              strokeDasharray={seg.dashArray}
              strokeDashoffset={seg.dashOffset}
              strokeLinecap="butt"
              transform="rotate(-90 60 60)"
            />
          ))}
          <text
            x="60"
            y="56"
            textAnchor="middle"
            fontSize="22"
            fontWeight="bold"
            fill="var(--color-ink)"
          >
            {total}
          </text>
          <text
            x="60"
            y="72"
            textAnchor="middle"
            fontSize="10"
            fill="var(--color-steel)"
          >
            题目
          </text>
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3">
        {segments.map((seg) => (
          <div key={seg.subject} className="flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ backgroundColor: seg.color }}
            />
            <span
              className="truncate flex-1"
              style={{ color: 'var(--color-ink)' }}
            >
              {seg.subject}
            </span>
            <span style={{ color: 'var(--color-steel)' }}>
              {(seg.pct * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== 子组件: ErrorTypeBarChart ====================

function ErrorTypeBarChart({ genes }: { genes: ErrorGeneTag[] }) {
  const sorted = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of genes) {
      counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([cat, count], i) => ({
        category: cat as ErrorGeneCategory,
        label: ERROR_LABELS[cat as ErrorGeneCategory] ?? cat,
        count,
        color: PALETTE[i % PALETTE.length],
      }))
      .sort((a, b) => b.count - a.count);
  }, [genes]);

  if (sorted.length === 0) {
    return (
      <div className="flex items-center justify-center h-32" style={{ color: 'var(--color-steel)' }}>
        <span className="text-sm">暂无错误记录</span>
      </div>
    );
  }

  const max = sorted[0]?.count ?? 0;

  return (
    <div className="space-y-2.5">
      {sorted.map((item) => (
        <div key={item.category} className="flex items-center gap-3 text-xs">
          <span
            className="w-16 text-right flex-shrink-0 font-medium truncate"
            style={{ color: 'var(--color-ink)' }}
            title={item.label}
          >
            {item.label}
          </span>
          <div className="flex-1 h-2 rounded-full" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${(item.count / max) * 100}%`,
                backgroundColor: item.color,
              }}
            />
          </div>
          <span className="w-8 text-right flex-shrink-0 font-bold" style={{ color: 'var(--color-ink)' }}>
            {item.count}
          </span>
        </div>
      ))}
    </div>
  );
}

// ==================== 子组件: WeakPointRecommendations ====================

function WeakPointRecommendations({
  plans,
  genes,
  onPractice,
}: {
  plans: WeaknessPlan[];
  genes: ErrorGeneTag[];
  onPractice?: (planId: string) => void;
}) {
  const top5 = useMemo(() => {
    return [...plans]
      .sort((a, b) => a.mastery - b.mastery)
      .slice(0, 5);
  }, [plans]);

  const geneMap = useMemo(() => {
    const map = new Map<string, ErrorGeneCategory[]>();
    for (const g of genes) {
      const list = map.get(g.knowledgePoint) ?? [];
      if (!list.includes(g.category)) list.push(g.category);
      map.set(g.knowledgePoint, list);
    }
    return map;
  }, [genes]);

  if (top5.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8" style={{ color: 'var(--color-steel)' }}>
        <Target size={32} className="mb-2 opacity-40" />
        <span className="text-sm">暂无弱点计划</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {top5.map((plan) => {
        const cats = geneMap.get(plan.knowledgePoint) ?? [plan.errorCategory];
        const mastery = Math.max(0, Math.min(100, plan.mastery));
        const strategy = PHASE_STRATEGY[plan.phase] ?? '建议继续练习';

        return (
          <div
            key={plan.id}
            className="rounded-lg p-3 transition-colors"
            style={{ backgroundColor: 'var(--color-canvas)' }}
          >
            {/* 头部: 知识点 + 阶段标签 */}
            <div className="flex items-center justify-between mb-2">
              <span
                className="text-sm font-bold truncate flex-1 mr-2"
                style={{ color: 'var(--color-ink)' }}
              >
                {plan.knowledgePoint}
              </span>
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                style={{
                  backgroundColor: 'var(--color-hairline)',
                  color: 'var(--color-steel)',
                }}
              >
                {plan.subject}
              </span>
            </div>

            {/* 掌握度进度条 */}
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] flex-shrink-0" style={{ color: 'var(--color-steel)' }}>
                掌握度
              </span>
              <div className="flex-1 h-2 rounded-full" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${mastery}%`,
                    backgroundColor:
                      mastery >= 80
                        ? 'var(--color-success)'
                        : mastery >= 50
                        ? 'var(--color-warning)'
                        : 'var(--color-error)',
                  }}
                />
              </div>
              <span className="text-[10px] font-bold flex-shrink-0 w-8 text-right" style={{ color: 'var(--color-ink)' }}>
                {mastery}%
              </span>
            </div>

            {/* 错误类型标签 */}
            <div className="flex flex-wrap gap-1 mb-2">
              {cats.slice(0, 3).map((cat) => (
                <span
                  key={cat}
                  className="text-[10px] px-1.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--color-hairline)',
                    color: 'var(--color-steel)',
                  }}
                >
                  {ERROR_LABELS[cat] ?? cat}
                </span>
              ))}
              {cats.length > 3 && (
                <span className="text-[10px]" style={{ color: 'var(--color-steel)' }}>
                  +{cats.length - 3}
                </span>
              )}
            </div>

            {/* 推荐策略 */}
            <p className="text-xs mb-2" style={{ color: 'var(--color-steel)' }}>
              {strategy}
            </p>

            {/* 练习按钮 */}
            {onPractice && plan.phase !== 'mastered' && (
              <button
                onClick={() => onPractice(plan.id)}
                className="text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-on-dark)',
                }}
              >
                开始练习
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ==================== 主组件 ====================

export function AnalysisDashboard({ records, genes, plans, onPractice }: AnalysisDashboardProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 学科分布 */}
      <ChartSection
        icon={<BookOpen size={16} style={{ color: 'var(--color-primary)' }} />}
        title="学科分布"
      >
        <SubjectDonut records={records} />
      </ChartSection>

      {/* 错误类型 */}
      <ChartSection
        icon={<BarChart2 size={16} style={{ color: 'var(--color-error)' }} />}
        title="错误类型分布"
      >
        <ErrorTypeBarChart genes={genes} />
      </ChartSection>

      {/* AI 弱点推荐 — 全宽 */}
      <div className="lg:col-span-2">
        <ChartSection
          icon={<Brain size={16} style={{ color: 'var(--color-warning)' }} />}
          title="AI 弱点练习推荐"
        >
          <WeakPointRecommendations plans={plans} genes={genes} onPractice={onPractice} />
        </ChartSection>
      </div>
    </div>
  );
}
