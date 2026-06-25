import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Flame, Target, Clock, Trophy, Brain, TrendingUp,
  RotateCcw, ChevronRight, Zap, AlertCircle, PieChart as PieChartIcon,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell, Tooltip,
} from 'recharts';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { getQuestionById } from '@/data/questions';
import { getMasteryColor, getMasteryLabel, getErrorGeneColor } from '@/utils/masteryColor';
import type { PracticeRecord } from '@/types';

interface Props {
  allRecords: PracticeRecord[];
  genesByRecordId: Map<string, { id: string; category: string }[]>;
  onNavigate: (view: 'manage', filter?: string) => void;
  onStartRedoByIds: (records: PracticeRecord[]) => void;
  reviewQueue: PracticeRecord[];
}

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.25 } },
};

// 错因分类中文标签
const ERROR_GENE_LABEL: Record<string, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '概念混淆',
  'misreading': '审题不清',
  'careless': '粗心大意',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
  '概念混淆': '概念混淆',
  '记忆偏差': '记忆偏差',
  '粗心': '粗心大意',
  '逻辑断链': '逻辑跳跃',
  '操作失误': '方法不当',
  '知识盲区': '应用困难',
  '题目理解': '审题不清',
  '表达不规范': '表达不规范',
};

export default function DashboardOverviewView({
  allRecords,
  genesByRecordId,
  onNavigate,
  onStartRedoByIds,
  reviewQueue,
}: Props) {
  const { plans } = useWrongNoteStore();

  const stats = useMemo(() => {
    const total = allRecords.length;
    let mastered = 0, learning = 0, failing = 0, stubborn = 0;
    const subjectMap = new Map<string, { total: number; wrong: number }>();

    allRecords.forEach(r => {
      const plan = plans.find(p => p.recordIds.includes(r.id));
      const level = deriveMasteryLevel(r, plan);
      if (level === 'mastered') mastered++;
      else if (level === 'failing' || level === 'struggling') failing++;
      else learning++;

      if (r.sm2Interval !== undefined && r.sm2Interval <= 3) stubborn++;

      const s = r.subject ?? '未分类';
      const prev = subjectMap.get(s) ?? { total: 0, wrong: 0 };
      prev.total++;
      if (!r.isCorrect) prev.wrong++;
      subjectMap.set(s, prev);
    });

    const subjects = Array.from(subjectMap.entries())
      .map(([name, d]) => ({ name, ...d, wrongRate: Math.round((d.wrong / d.total) * 100) }))
      .sort((a, b) => b.wrongRate - a.wrongRate);

    const catCount = new Map<string, number>();
    allRecords.forEach(r => {
      const genes = genesByRecordId.get(r.id) ?? [];
      genes.forEach(g => catCount.set(g.category, (catCount.get(g.category) ?? 0) + 1));
    });
    const topCategories = Array.from(catCount.entries())
      .map(([cat, count]) => ({ cat, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return { total, mastered, learning, failing, stubborn, subjects, topCategories };
  }, [allRecords, plans, genesByRecordId]);

  const masteryRate = stats.total > 0 ? Math.round((stats.mastered / stats.total) * 100) : 0;
  const stubbornRecords = allRecords.filter(r => r.sm2Interval !== undefined && r.sm2Interval <= 3).slice(0, 4);

  // Recharts 数据：错因分布
  const errorGeneChartData = stats.topCategories.map(({ cat, count }) => ({
    name: ERROR_GENE_LABEL[cat] || cat,
    count,
    fill: getErrorGeneColor(cat),
  }));

  // Recharts 数据：科目诊断
  const subjectChartData = stats.subjects.slice(0, 5).map(s => ({
    name: s.name,
    wrongRate: s.wrongRate,
    fill: getMasteryColor(100 - s.wrongRate),
  }));

  return (
    <motion.div
      className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      variants={stagger}
      initial="hidden"
      animate="visible"
    >
      {/* ====== 核心指标行：4 个数据卡（带色彩语义） ====== */}
      <motion.div variants={fadeUp} className="card-stat flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Target size={13} style={{ color: 'var(--color-steel)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>总错题</span>
          </div>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-ink)' }} />
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-h4" style={{ color: 'var(--color-ink)', fontWeight: 700 }}>{stats.total}</span>
          <span className="text-micro" style={{ color: 'var(--color-muted)' }}>题</span>
        </div>
      </motion.div>

      <motion.div variants={fadeUp} className="card-stat flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Trophy size={13} style={{ color: 'var(--color-success)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>已掌握</span>
          </div>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-success)' }} />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-h4" style={{ color: 'var(--color-success)', fontWeight: 700 }}>{stats.mastered}</span>
          <span
            className="text-micro px-1.5 py-0.5 rounded font-mono"
            style={{ background: 'var(--color-success-soft)', color: 'var(--color-success)' }}
          >
            {masteryRate}%
          </span>
        </div>
      </motion.div>

      <motion.div variants={fadeUp} className="card-stat flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Clock size={13} style={{ color: 'var(--color-warning)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>学习中</span>
          </div>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-warning)' }} />
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-h4" style={{ color: 'var(--color-warning)', fontWeight: 700 }}>{stats.learning}</span>
          <span className="text-micro" style={{ color: 'var(--color-muted)' }}>题</span>
        </div>
      </motion.div>

      <motion.div variants={fadeUp} className="card-stat flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Zap size={13} style={{ color: 'var(--color-error)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>薄弱</span>
          </div>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-error)' }} />
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-h4" style={{ color: 'var(--color-error)', fontWeight: 700 }}>{stats.failing}</span>
          <span className="text-micro" style={{ color: 'var(--color-muted)' }}>题</span>
        </div>
      </motion.div>

      {/* ====== 顽固错题（重点卡，跨2列） ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 card-elevated p-5 cursor-pointer group"
        onClick={() => onNavigate('manage', 'stubborn')}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ background: 'var(--color-error-soft)' }}
            >
              <Flame size={14} style={{ color: 'var(--color-error)' }} />
            </div>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>顽固错题</span>
            <span
              className="text-micro px-1.5 py-0.5 rounded font-mono font-bold"
              style={{ background: 'var(--color-error-soft)', color: 'var(--color-error)' }}
            >
              {stats.stubborn}
            </span>
          </div>
          <ChevronRight size={15} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-muted)' }} />
        </div>
        <p className="text-caption mb-3" style={{ color: 'var(--color-steel)' }}>
          间隔 ≤3 天，反复出错，建议优先攻克
        </p>
        {stubbornRecords.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            {stubbornRecords.map(r => (
              <button
                key={r.id}
                onClick={(e) => { e.stopPropagation(); onStartRedoByIds([r]); }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-md transition-colors text-left group/item"
                style={{ background: 'var(--color-surface)' }}
              >
                <AlertCircle size={12} className="shrink-0" style={{ color: 'var(--color-error)' }} />
                <span className="text-caption truncate flex-1" style={{ color: 'var(--color-ink)' }}>
                  {(getQuestionById(r.questionId)?.question ?? r.questionId).slice(0, 32)}
                </span>
                <RotateCcw size={11} className="ml-auto opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0" style={{ color: 'var(--color-steel)' }} />
              </button>
            ))}
          </div>
        ) : (
          <p className="text-caption" style={{ color: 'var(--color-muted)' }}>暂无顽固错题</p>
        )}
      </motion.div>

      {/* ====== 错因分布（跨2列，Recharts 横向条形图） ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 card-elevated p-5"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ background: 'var(--color-warning-soft)' }}
            >
              <Brain size={14} style={{ color: 'var(--color-warning)' }} />
            </div>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>错因分布</span>
          </div>
          <span className="text-micro" style={{ color: 'var(--color-muted)' }}>按频次降序</span>
        </div>
        {errorGeneChartData.length > 0 ? (
          <div style={{ width: '100%', height: Math.max(160, errorGeneChartData.length * 32) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={errorGeneChartData}
                layout="vertical"
                margin={{ top: 0, right: 24, bottom: 0, left: 0 }}
                barCategoryGap={6}
              >
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={72}
                  tick={{ fontSize: 11, fill: 'var(--color-ink)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--color-surface)', opacity: 0.5 }}
                  contentStyle={{
                    background: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {errorGeneChartData.map((entry, index) => (
                    <Cell key={index} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-8">
            <PieChartIcon size={28} style={{ color: 'var(--color-muted)', opacity: 0.4 }} />
            <p className="text-caption mt-2" style={{ color: 'var(--color-steel)' }}>暂无错因分析数据</p>
          </div>
        )}
      </motion.div>

      {/* ====== 科目诊断（跨2列，Recharts 横向条形图 + 色彩梯度） ====== */}
      <motion.div variants={fadeUp} className="sm:col-span-2 card-elevated p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ background: 'var(--color-info-soft)' }}
            >
              <TrendingUp size={14} style={{ color: 'var(--color-primary)' }} />
            </div>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>科目诊断</span>
          </div>
          <span className="text-micro" style={{ color: 'var(--color-muted)' }}>错误率升序</span>
        </div>
        {subjectChartData.length > 0 ? (
          <div className="flex flex-col gap-2">
            {subjectChartData.map(({ name, wrongRate, fill }) => {
              const masteryRate = 100 - wrongRate;
              const label = getMasteryLabel(masteryRate);
              return (
                <button
                  key={name}
                  onClick={() => onStartRedoByIds(allRecords.filter(r => r.subject === name))}
                  className="flex items-center gap-3 px-2 py-1.5 rounded-md transition-colors text-left hover:bg-[var(--color-surface)]"
                >
                  <span className="text-caption w-24 shrink-0 truncate" style={{ color: 'var(--color-ink)' }}>
                    {name}
                  </span>
                  <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface)' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${wrongRate}%`, background: fill }}
                    />
                  </div>
                  <span
                    className="text-micro px-1.5 py-0.5 rounded font-medium shrink-0"
                    style={{ background: `${fill}1a`, color: fill, minWidth: 48, textAlign: 'center' }}
                  >
                    {label}
                  </span>
                  <span className="text-caption-bold font-mono w-9 text-right shrink-0" style={{ color: 'var(--color-ink)' }}>
                    {wrongRate}%
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-caption" style={{ color: 'var(--color-muted)' }}>暂无科目数据</p>
        )}
      </motion.div>

      {/* ====== 今日复习 CTA（跨2列） ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 flex items-center justify-center"
      >
        <button
          onClick={() => reviewQueue.length > 0 && onStartRedoByIds(reviewQueue)}
          disabled={reviewQueue.length === 0}
          className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg text-body-md-medium transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
          style={{
            background: 'var(--color-primary)',
            color: '#FFF',
            boxShadow: reviewQueue.length > 0 ? 'var(--shadow-primary-glow)' : 'none',
          }}
        >
          <RotateCcw size={17} />
          {reviewQueue.length > 0 ? `开始智能复习 · 今日 ${reviewQueue.length} 题` : '今日无待复习错题'}
        </button>
      </motion.div>
    </motion.div>
  );
}
