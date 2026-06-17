import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Flame, Target, Clock, Trophy, Brain, TrendingUp,
  RotateCcw, ChevronRight, Zap,
} from 'lucide-react';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { getQuestionById } from '@/data/questions';
import type { PracticeRecord, MasteryLevel } from '@/types';

interface Props {
  allRecords: PracticeRecord[];
  genesByRecordId: Map<string, { id: string; category: string }[]>;
  onNavigate: (view: 'manage', filter?: string) => void;
  onStartRedo: (subject: string) => void;
}

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};
const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

// 最常见的错误类别 Top 8
const ERROR_CATEGORIES = [
  { key: '概念混淆', emoji: '💡', label: '概念混淆' },
  { key: '记忆偏差', emoji: '🧠', label: '记忆偏差' },
  { key: '粗心', emoji: '😐', label: '粗心大意' },
  { key: '逻辑断链', emoji: '🔗', label: '逻辑断链' },
  { key: '操作失误', emoji: '🔧', label: '操作失误' },
  { key: '知识盲区', emoji: '❓', label: '知识盲区' },
  { key: '题目理解', emoji: '📖', label: '题目理解偏差' },
  { key: '表达不规范', emoji: '✏️', label: '表达不规范' },
];

export default function DashboardOverviewView({
  allRecords,
  genesByRecordId,
  onNavigate,
  onStartRedo,
}: Props) {
  const { plans } = useWrongNoteStore();

  // 统计数据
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

      // 顽固错题 (SM-2 interval 仍然很小)
      if (r.sm2Interval !== undefined && r.sm2Interval <= 3) stubborn++;

      // 科目统计
      const s = r.subject ?? '未分类';
      const prev = subjectMap.get(s) ?? { total: 0, wrong: 0 };
      prev.total++;
      if (!r.isCorrect) prev.wrong++;
      subjectMap.set(s, prev);
    });

    const subjects = Array.from(subjectMap.entries())
      .map(([name, d]) => ({ name, ...d, wrongRate: Math.round((d.wrong / d.total) * 100) }))
      .sort((a, b) => b.wrongRate - a.wrongRate);

    // 错因分布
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

  return (
    <motion.div
      className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      variants={stagger}
      initial="hidden"
      animate="visible"
    >
      {/* ====== 顽固错题卡片 - 突出显示 ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 card-base p-5 cursor-pointer group"
        style={{ borderLeft: '3px solid var(--color-error)' }}
        onClick={() => onNavigate('manage', 'stubborn')}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Flame size={18} style={{ color: 'var(--color-error)' }} />
            <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
              🔥 顽固错题
            </span>
          </div>
          <ChevronRight size={16} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-muted)' }} />
        </div>
        <div className="flex items-end gap-3">
          <span className="text-3xl font-bold" style={{ color: 'var(--color-error)' }}>
            {stats.stubborn}
          </span>
          <span className="text-sm mb-1" style={{ color: 'var(--color-steel)' }}>
            题反复错误，间隔 ≤3 天
          </span>
        </div>
        <div className="mt-3 flex gap-2 flex-wrap">
          {allRecords
            .filter(r => r.sm2Interval !== undefined && r.sm2Interval <= 3)
            .slice(0, 5)
            .map(r => (
              <button
                key={r.id}
                onClick={(e) => { e.stopPropagation(); onStartRedo(r.subject ?? ''); }}
                className="text-xs px-2 py-1 rounded-md transition-colors"
                style={{
                  background: 'var(--color-surface)',
                  color: 'var(--color-ink)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                {(getQuestionById(r.questionId)?.question ?? r.questionId).slice(0, 20)}
              </button>
            ))}
        </div>
      </motion.div>

      {/* ====== 错因进化热力图 ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 card-base p-5 cursor-pointer group"
        style={{ borderLeft: '3px solid var(--color-warning)' }}
        onClick={() => onNavigate('manage')}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Brain size={18} style={{ color: 'var(--color-warning)' }} />
            <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
              🧬 错因进化热力图
            </span>
          </div>
          <ChevronRight size={16} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-muted)' }} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {stats.topCategories.map(({ cat, count }) => {
            const intensity = Math.min(count / (stats.total * 0.3), 1);
            const catInfo = ERROR_CATEGORIES.find(c => c.key === cat);
            return (
              <div
                key={cat}
                className="flex flex-col items-center p-2 rounded-lg transition-transform hover:scale-[1.03]"
                style={{
                  background: `rgba(245, 158, 11, ${0.05 + intensity * 0.15})`,
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <span className="text-lg">{catInfo?.emoji ?? '📌'}</span>
                <span className="text-[10px] mt-1 font-medium" style={{ color: 'var(--color-ink)' }}>
                  {catInfo?.label ?? cat}
                </span>
                <span className="text-xs font-bold" style={{ color: 'var(--color-warning)' }}>
                  {count}题
                </span>
              </div>
            );
          })}
        </div>
      </motion.div>

      {/* ====== 总览数字卡片 ====== */}
      <motion.div variants={fadeUp} className="card-base p-4">
        <div className="flex items-center gap-2 mb-2">
          <Target size={16} style={{ color: 'var(--color-primary)' }} />
          <span className="text-xs font-medium" style={{ color: 'var(--color-steel)' }}>总错题</span>
        </div>
        <span className="text-2xl font-bold" style={{ color: 'var(--color-ink)' }}>{stats.total}</span>
        <span className="text-xs ml-1" style={{ color: 'var(--color-steel)' }}>题</span>
      </motion.div>

      <motion.div variants={fadeUp} className="card-base p-4">
        <div className="flex items-center gap-2 mb-2">
          <Trophy size={16} style={{ color: 'var(--color-success)' }} />
          <span className="text-xs font-medium" style={{ color: 'var(--color-steel)' }}>已掌握</span>
        </div>
        <span className="text-2xl font-bold" style={{ color: 'var(--color-success)' }}>{stats.mastered}</span>
        <span className="text-xs ml-1" style={{ color: 'var(--color-steel)' }}>
          {masteryRate}%
        </span>
      </motion.div>

      <motion.div variants={fadeUp} className="card-base p-4">
        <div className="flex items-center gap-2 mb-2">
          <Clock size={16} style={{ color: '#F59E0B' }} />
          <span className="text-xs font-medium" style={{ color: 'var(--color-steel)' }}>学习中</span>
        </div>
        <span className="text-2xl font-bold" style={{ color: '#F59E0B' }}>{stats.learning}</span>
        <span className="text-xs ml-1" style={{ color: 'var(--color-steel)' }}>题</span>
      </motion.div>

      <motion.div variants={fadeUp} className="card-base p-4">
        <div className="flex items-center gap-2 mb-2">
          <Zap size={16} style={{ color: 'var(--color-error)' }} />
          <span className="text-xs font-medium" style={{ color: 'var(--color-steel)' }}>薄弱</span>
        </div>
        <span className="text-2xl font-bold" style={{ color: 'var(--color-error)' }}>{stats.failing}</span>
        <span className="text-xs ml-1" style={{ color: 'var(--color-steel)' }}>题</span>
      </motion.div>

      {/* ====== 科目诊断卡片 ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 card-base p-5"
      >
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp size={18} style={{ color: 'var(--color-primary)' }} />
          <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
            📊 科目诊断
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {stats.subjects.slice(0, 5).map(({ name, total, wrongRate }) => (
            <button
              key={name}
              onClick={() => onStartRedo(name)}
              className="flex items-center gap-3 p-2 rounded-lg transition-all hover:scale-[1.01]"
              style={{ background: 'var(--color-surface)' }}
            >
              <span className="text-xs font-medium w-24 truncate text-left" style={{ color: 'var(--color-ink)' }}>
                {name}
              </span>
              <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-canvas)' }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${wrongRate}%`,
                    background: wrongRate > 60 ? 'var(--color-error)' : wrongRate > 30 ? '#F59E0B' : 'var(--color-success)',
                  }}
                />
              </div>
              <span className="text-xs font-bold w-10 text-right" style={{ color: 'var(--color-ink)' }}>
                {wrongRate}%
              </span>
            </button>
          ))}
        </div>
      </motion.div>

      {/* ====== 开始复习 CTA ====== */}
      <motion.div
        variants={fadeUp}
        className="sm:col-span-2 flex items-center justify-center"
      >
        <button
          onClick={() => onStartRedo(stats.subjects[0]?.name ?? '')}
          className="flex items-center gap-3 px-8 py-4 rounded-xl text-base font-semibold transition-all hover:scale-[1.02] active:scale-[0.98]"
          style={{
            background: 'var(--color-primary)',
            color: '#FFF',
            boxShadow: '0 4px 16px var(--color-primary)',
          }}
        >
          <RotateCcw size={20} />
          开始智能复习
        </button>
      </motion.div>
    </motion.div>
  );
}
