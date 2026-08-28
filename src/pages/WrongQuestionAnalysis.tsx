import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import { useWrongNoteStore, deriveMasteryLevel } from '@/store/useWrongNoteStore';
import { RadarChart, calculateRadarData } from '@/components/RadarChart';
import { AnalysisDashboard } from '@/components/AnalysisDashboard';
import { KnowledgeGraphPanel } from '@/components/KnowledgeGraphPanel';
import type { PracticeRecord } from '@/types';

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
  }, [fetchRecords, fetchPlans, fetchGenes]);

  /* ── 雷达图数据 ── */
  const radarData = useMemo(() => {
    const totalByCategory = new Map<string, number>();
    genes.forEach((g) => {
      totalByCategory.set(g.category, (totalByCategory.get(g.category) ?? 0) + 1);
    });
    return calculateRadarData(genes, totalByCategory);
  }, [genes]);

  /* ── 知识图谱数据 ── */
  const knowledgeTrees = useMemo(() => {
    const tree: Record<string, { id: string; label: string }[]> = {};
    const seen = new Map<string, Set<string>>();
    for (const p of plans) {
      if (!seen.has(p.subject)) seen.set(p.subject, new Set());
      const subjectPoints = seen.get(p.subject);
      if (subjectPoints) subjectPoints.add(p.knowledgePoint);
    }
    for (const [subject, kps] of seen) {
      tree[subject] = [...kps].map((kp) => ({ id: `${subject}::${kp}`, label: kp }));
    }
    return tree;
  }, [plans]);

  const knowledgeMasteryMap = useMemo(() => {
    const map = new Map<string, number>();
    // Group plans by subject+knowledgePoint, average mastery
    const grouped = new Map<string, number[]>();
    for (const p of plans) {
      const key = `${p.subject}::${p.knowledgePoint}`;
      if (!grouped.has(key)) grouped.set(key, []);
      const values = grouped.get(key);
      if (values) values.push(p.mastery);
    }
    for (const [key, values] of grouped) {
      map.set(key, Math.round(values.reduce((s, v) => s + v, 0) / values.length));
    }
    return map;
  }, [plans]);

  /* ── 7日复习趋势 ── */
  const trendData = useMemo(() => {
    const days: { label: string; total: number }[] = [];
    // 以本地午夜为桶边界：今天的记录归今天，而非被算进以当前时刻回推的"昨天"桶
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(midnight);
      d.setDate(d.getDate() - i);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const label = `${d.getMonth() + 1}/${d.getDate()}`;
      const count = records.filter((r) => r.answeredAt >= dayStart && r.answeredAt < dayEnd).length;
      days.push({ label, total: count });
    }
    const max = Math.max(...days.map((d) => d.total), 1);
    return { days, max };
  }, [records]);

  /* ── 掌握度概览 ── */
  const masteryOverview = useMemo(() => {
    const buckets: Record<string, number> = { new: 0, failing: 0, struggling: 0, learning: 0, mastered: 0 };
    const recordMap = new Map(records.map((r) => [r.id, r]));
    plans.forEach((p) => {
      const firstId = p.recordIds[0];
      const rec = firstId ? recordMap.get(firstId) : undefined;
      const level = deriveMasteryLevel(rec || ({ reviewedCount: 0 } as PracticeRecord), p);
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
        <div
          className="w-8 h-8 border-2 rounded-full animate-spin"
          style={{ borderColor: 'var(--color-hairline)', borderTopColor: 'var(--color-primary)' }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto pb-8">
      {/* 顶栏 */}
      <div
        className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 border-b"
        style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-bg)' }}
      >
        <button
          onClick={() => navigate(-1)}
          className="p-1.5 rounded-md transition-colors hover:opacity-80"
          style={{ color: 'var(--color-steel)' }}
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-body-md-bold" style={{ color: 'var(--color-ink)' }}>
          错题深度分析
        </h1>
      </div>

      <div className="px-4 pt-4 space-y-5">
        {/* 概览卡片 */}
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="总错题" value={stats.total} color="var(--color-error)" />
          <StatCard label="待复习" value={stats.due} color="#f59e0b" />
          <StatCard label="本周新增" value={stats.thisWeek} color="var(--color-primary)" />
        </div>

        {/* 六维能力雷达图 */}
        <div className="card-base !p-4">
          <h3 className="text-body-sm-bold mb-3" style={{ color: 'var(--color-ink)' }}>
            六维能力分析
          </h3>
          <div className="flex justify-center">
            <RadarChart data={radarData} size={280} />
          </div>
        </div>

        {/* 分析仪表板：学科分布 + 错误类型 + AI弱点推荐 */}
        <AnalysisDashboard records={records} genes={genes} plans={plans} />

        {/* 知识点图谱 */}
        <div className="card-base !p-4">
          <h3 className="text-body-sm-bold mb-3" style={{ color: 'var(--color-ink)' }}>
            知识点图谱
          </h3>
          <KnowledgeGraphPanel
            genes={genes}
            plans={plans}
            knowledgeMasteryMap={knowledgeMasteryMap}
            knowledgeTrees={knowledgeTrees}
          />
        </div>

        {/* 7日错题趋势 */}
        <div className="card-base !p-4">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={16} style={{ color: 'var(--color-primary)' }} />
            <h3 className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>
              7 日错题趋势
            </h3>
          </div>
          <div className="flex items-end gap-1.5" style={{ height: 120 }}>
            {trendData.days.map((day, i) => {
              const h = trendData.max > 0 ? Math.max((day.total / trendData.max) * 100, 4) : 4;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    {day.total || ''}
                  </span>
                  <div
                    className="w-full rounded-t-md transition-all duration-500"
                    style={{
                      height: `${h}%`,
                      backgroundColor: day.total > 0 ? 'var(--color-error)' : 'var(--color-hairline)',
                      opacity: day.total > 0 ? 0.7 + (day.total / trendData.max) * 0.3 : 0.3,
                    }}
                  />
                  <span className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 掌握度概览 */}
        <div className="card-base !p-4">
          <h3 className="text-body-sm-bold mb-3" style={{ color: 'var(--color-ink)' }}>
            掌握度概览
          </h3>
          <div className="flex gap-2">
            {(Object.entries(MASTERY_COLORS) as [string, string][]).map(([key, color]) => {
              const count = masteryOverview[key] || 0;
              const labels: Record<string, string> = {
                new: '未练',
                failing: '薄弱',
                struggling: '挣扎',
                learning: '学习中',
                mastered: '已掌握',
              };
              return (
                <div
                  key={key}
                  className="flex-1 text-center p-2 rounded-lg"
                  style={{ backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}
                >
                  <p className="text-h5" style={{ color }}>
                    {count}
                  </p>
                  <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    {labels[key]}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 子组件 ── */

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card-base !p-3 text-center">
      <p className="text-h4" style={{ color }}>
        {value}
      </p>
      <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
        {label}
      </p>
    </div>
  );
}
