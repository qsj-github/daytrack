import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, Flame, TrendingUp, BookOpen } from 'lucide-react';
import { useWrongNoteStore, deriveMasteryLevel } from '@/store/useWrongNoteStore';
import type { ErrorGeneCategory, WeaknessPlan, ErrorGeneTag, PracticeRecord } from '@/types';

/* ── 错误基因中文映射 ── */
const CATEGORY_LABEL: Record<ErrorGeneCategory, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '知识混淆',
  'misreading': '审题不清',
  'careless': '粗心大意',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
};

const CATEGORY_COLOR: Record<ErrorGeneCategory, string> = {
  'concept-forgotten': 'var(--color-error)',
  'concept-misunderstood': '#e879f9',
  'application-failure': 'var(--color-primary)',
  'confusion': '#f59e0b',
  'misreading': '#06b6d4',
  'careless': '#8b5cf6',
  'calculation': '#ec4899',
  'method': '#14b8a6',
  'time-pressure': '#f97316',
  'logic-gap': '#6366f1',
};

/* ── 掌握度颜色 ── */
const MASTERY_COLORS = {
  new: 'var(--color-steel)',
  failing: 'var(--color-error)',
  struggling: '#f59e0b',
  learning: 'var(--color-primary)',
  mastered: 'var(--color-success)',
};

export default function WrongQuestionAnalysis() {
  const navigate = useNavigate();
  const { records, plans, genes, fetchRecords, fetchPlans, fetchGenes, isLoading } = useWrongNoteStore();

  useEffect(() => {
    fetchRecords();
    fetchPlans();
    fetchGenes();
  }, []);

  /* ── 1. 错误类型分布 ── */
  const errorTypeData = useMemo(() => {
    const counts = new Map<ErrorGeneCategory, number>();
    genes.forEach((g) => {
      counts.set(g.category, (counts.get(g.category) || 0) + 1);
    });
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const max = sorted[0]?.[1] || 1;
    return sorted.map(([cat, count]) => ({
      category: cat,
      label: CATEGORY_LABEL[cat] || cat,
      count,
      pct: Math.round((count / max) * 100),
      color: CATEGORY_COLOR[cat] || 'var(--color-steel)',
    }));
  }, [genes]);

  /* ── 2. 知识点弱点热力图 ── */
  const weaknessData = useMemo(() => {
    const planMap = new Map<string, WeaknessPlan[]>();
    plans.forEach((p) => {
      const key = p.knowledgePoint;
      if (!planMap.has(key)) planMap.set(key, []);
      planMap.get(key)!.push(p);
    });
    return [...planMap.entries()]
      .map(([kp, ps]) => {
        const avgMastery = Math.round(ps.reduce((s, p) => s + p.mastery, 0) / ps.length);
        const totalPractice = ps.reduce((s, p) => s + p.practiceCount, 0);
        const subject = ps[0].subject;
        return { knowledgePoint: kp, avgMastery, totalPractice, subject, planCount: ps.length };
      })
      .sort((a, b) => a.avgMastery - b.avgMastery)
      .slice(0, 12);
  }, [plans]);

  /* ── 3. 7日复习趋势 ── */
  const trendData = useMemo(() => {
    const now = Date.now();
    const days: { label: string; total: number; wrong: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dayStart = now - i * 86400000;
      const dayEnd = dayStart + 86400000;
      const d = new Date(dayStart);
      const label = `${d.getMonth() + 1}/${d.getDate()}`;
      // records 只有错题，但我们需要看每天的错题数
      const dayRecords = records.filter((r) => r.answeredAt >= dayStart && r.answeredAt < dayEnd);
      days.push({ label, total: dayRecords.length, wrong: dayRecords.length });
    }
    const max = Math.max(...days.map((d) => d.total), 1);
    return { days, max };
  }, [records]);

  /* ── 4. 科目分布 ── */
  const subjectData = useMemo(() => {
    const counts = new Map<string, number>();
    records.forEach((r) => {
      counts.set(r.subject, (counts.get(r.subject) || 0) + 1);
    });
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((s, [, c]) => s + c, 0) || 1;
    const colors = [
      'var(--color-primary)', 'var(--color-error)', 'var(--color-success)',
      '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#14b8a6',
    ];
    return sorted.map(([subj, count], i) => ({
      subject: subj,
      count,
      pct: Math.round((count / total) * 100),
      color: colors[i % colors.length],
    }));
  }, [records]);

  /* ── 掌握度概览 ── */
  const masteryOverview = useMemo(() => {
    const buckets: Record<string, number> = { new: 0, failing: 0, struggling: 0, learning: 0, mastered: 0 };
    const recordMap = new Map(records.map((r) => [r.id, r]));
    plans.forEach((p) => {
      // 找一个关联 record 来算 masteryLevel
      const rec = p.recordIds.length > 0 ? recordMap.get(p.recordIds[0]) : undefined;
      const level = deriveMasteryLevel(rec || { reviewedCount: 0 } as PracticeRecord, p);
      buckets[level] = (buckets[level] || 0) + 1;
    });
    return buckets;
  }, [records, plans]);

  const stats = useMemo(() => {
    const total = records.length;
    const now = Date.now();
    const due = records.filter((r) => !r.nextReviewAt || r.nextReviewAt <= now).length;
    const weekAgo = now - 7 * 86400000;
    const thisWeek = records.filter((r) => r.answeredAt >= weekAgo).length;
    return { total, due, thisWeek };
  }, [records]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center" style={{ height: '60vh' }}>
        <div className="w-8 h-8 border-2 rounded-full animate-spin" style={{ borderColor: 'var(--color-hairline)', borderTopColor: 'var(--color-primary)' }} />
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto pb-8">
      {/* 顶栏 */}
      <div className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-bg)' }}>
        <button onClick={() => navigate(-1)} className="p-1.5 rounded-md transition-colors hover:opacity-80" style={{ color: 'var(--color-steel)' }}>
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-body-md-bold" style={{ color: 'var(--color-ink)' }}>错题深度分析</h1>
      </div>

      <div className="px-4 pt-4 space-y-5">
        {/* 概览卡片 */}
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="总错题" value={stats.total} color="var(--color-error)" />
          <StatCard label="待复习" value={stats.due} color="#f59e0b" />
          <StatCard label="本周新增" value={stats.thisWeek} color="var(--color-primary)" />
        </div>

        {/* 图表 1: 错误类型分布 */}
        <ChartSection icon={<BarChart3 size={16} />} title="错误类型分布">
          {errorTypeData.length === 0 ? (
            <EmptyHint />
          ) : (
            <div className="space-y-2.5">
              {errorTypeData.map((item) => (
                <div key={item.category} className="flex items-center gap-3">
                  <span className="text-caption w-16 shrink-0 text-right" style={{ color: 'var(--color-ink)' }}>{item.label}</span>
                  <div className="flex-1 h-5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                  <span className="text-caption-bold w-8 text-right" style={{ color: 'var(--color-ink)' }}>{item.count}</span>
                </div>
              ))}
            </div>
          )}
        </ChartSection>

        {/* 图表 2: 知识点弱点热力图 */}
        <ChartSection icon={<Flame size={16} />} title="知识点弱点热力图">
          {weaknessData.length === 0 ? (
            <EmptyHint />
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {weaknessData.map((item) => {
                const heatColor = item.avgMastery < 30
                  ? 'var(--color-error)'
                  : item.avgMastery < 60
                    ? '#f59e0b'
                    : 'var(--color-success)';
                const opacity = 0.2 + (item.avgMastery / 100) * 0.8;
                return (
                  <div
                    key={item.knowledgePoint}
                    className="p-2.5 rounded-lg border text-center"
                    style={{
                      borderColor: heatColor,
                      backgroundColor: `color-mix(in srgb, ${heatColor} ${Math.round(opacity * 15)}%, transparent)`,
                    }}
                  >
                    <p className="text-caption-bold truncate" style={{ color: 'var(--color-ink)' }}>
                      {item.knowledgePoint}
                    </p>
                    <p className="text-micro mt-0.5" style={{ color: 'var(--color-steel)' }}>
                      {item.avgMastery}% 掌握
                    </p>
                    <div className="mt-1.5 w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                      <div className="h-full rounded-full" style={{ width: `${item.avgMastery}%`, backgroundColor: heatColor }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ChartSection>

        {/* 图表 3: 7日复习趋势 */}
        <ChartSection icon={<TrendingUp size={16} />} title="7 日错题趋势">
          <div className="flex items-end gap-1.5" style={{ height: 120 }}>
            {trendData.days.map((day, i) => {
              const h = trendData.max > 0 ? Math.max((day.total / trendData.max) * 100, 4) : 4;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{day.total || ''}</span>
                  <div
                    className="w-full rounded-t-md transition-all duration-500"
                    style={{
                      height: `${h}%`,
                      backgroundColor: day.total > 0 ? 'var(--color-error)' : 'var(--color-hairline)',
                      opacity: day.total > 0 ? 0.7 + (day.total / trendData.max) * 0.3 : 0.3,
                    }}
                  />
                  <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{day.label}</span>
                </div>
              );
            })}
          </div>
        </ChartSection>

        {/* 图表 4: 科目分布 */}
        <ChartSection icon={<BookOpen size={16} />} title="科目错题分布">
          {subjectData.length === 0 ? (
            <EmptyHint />
          ) : (
            <div className="space-y-3">
              {/* 环形进度条（纯 CSS） */}
              <div className="flex justify-center">
                <div className="relative w-32 h-32">
                  <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                    {(() => {
                      let offset = 0;
                      return subjectData.map((item, i) => {
                        const dashArray = `${item.pct} ${100 - item.pct}`;
                        const el = (
                          <circle
                            key={item.subject}
                            cx="18" cy="18" r="15.9"
                            fill="none"
                            stroke={item.color}
                            strokeWidth="3"
                            strokeDasharray={dashArray}
                            strokeDashoffset={`${-offset}`}
                            strokeLinecap="round"
                          />
                        );
                        offset += item.pct;
                        return el;
                      });
                    })()}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-h4" style={{ color: 'var(--color-ink)' }}>{records.length}</span>
                    <span className="text-micro" style={{ color: 'var(--color-steel)' }}>总错题</span>
                  </div>
                </div>
              </div>
              {/* 图例 */}
              <div className="grid grid-cols-2 gap-2">
                {subjectData.map((item) => (
                  <div key={item.subject} className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="text-caption truncate" style={{ color: 'var(--color-ink)' }}>{item.subject}</span>
                    <span className="text-caption-bold ml-auto" style={{ color: 'var(--color-steel)' }}>{item.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartSection>

        {/* 掌握度概览 */}
        <ChartSection icon={<BarChart3 size={16} />} title="掌握度概览">
          <div className="flex gap-2">
            {(Object.entries(MASTERY_COLORS) as [string, string][]).map(([key, color]) => {
              const count = masteryOverview[key] || 0;
              const labels: Record<string, string> = {
                new: '未练', failing: '薄弱', struggling: '挣扎', learning: '学习中', mastered: '已掌握',
              };
              return (
                <div key={key} className="flex-1 text-center p-2 rounded-lg" style={{ backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}>
                  <p className="text-h5" style={{ color }}>{count}</p>
                  <p className="text-micro" style={{ color: 'var(--color-steel)' }}>{labels[key]}</p>
                </div>
              );
            })}
          </div>
        </ChartSection>
      </div>
    </div>
  );
}

/* ── 子组件 ── */

function ChartSection({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="card-base !p-4">
      <div className="flex items-center gap-2 mb-3">
        <span style={{ color: 'var(--color-primary)' }}>{icon}</span>
        <h3 className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>{title}</h3>
      </div>
      {children}
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card-base !p-3 text-center">
      <p className="text-h4" style={{ color }}>{value}</p>
      <p className="text-micro" style={{ color: 'var(--color-steel)' }}>{label}</p>
    </div>
  );
}

function EmptyHint() {
  return (
    <div className="py-6 text-center">
      <p className="text-body-sm" style={{ color: 'var(--color-steel)' }}>暂无数据</p>
      <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>开始练习后这里会显示分析结果</p>
    </div>
  );
}
