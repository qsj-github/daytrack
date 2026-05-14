import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, BookOpen, Target, TrendingUp, Filter, AlertTriangle, Sparkles } from 'lucide-react';
import { useWeaknessStore } from '../store/useWeaknessStore';
import { WeaknessPlanCard } from '../components/WeaknessPlanCard';
import type { RepairPhase, WeaknessPlan } from '../types';
import { REPAIR_PHASE_META } from '../types';

const PHASE_TABS: Array<{ key: RepairPhase | 'all'; label: string; icon: string }> = [
  { key: 'all', label: '全部', icon: '📋' },
  { key: 'detected', label: '已发现', icon: '🔍' },
  { key: 'learning', label: '学习中', icon: '📖' },
  { key: 'practicing', label: '练习中', icon: '✏️' },
  { key: 'reviewing', label: '复习中', icon: '🔄' },
  { key: 'mastered', label: '已掌握', icon: '✅' },
];

export function WeaknessPage() {
  const navigate = useNavigate();
  const { plans, isLoading, fetchPlans, advancePhase } = useWeaknessStore();
  const [filterPhase, setFilterPhase] = useState<RepairPhase | 'all'>('all');
  const [dueOnly, setDueOnly] = useState(false);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const now = Date.now();
  const filteredPlans = plans.filter(p => {
    if (filterPhase !== 'all' && p.phase !== filterPhase) return false;
    if (dueOnly && (p.phase === 'mastered' || p.nextReviewAt > now)) return false;
    return true;
  });

  const dueCount = plans.filter(p => p.phase !== 'mastered' && p.nextReviewAt <= now).length;
  const activeCount = plans.filter(p => p.phase !== 'mastered').length;
  const masteredCount = plans.filter(p => p.phase === 'mastered').length;

  const handleStartLearning = (plan: WeaknessPlan) => {
    navigate(`/knowledge?subject=${plan.subject}`);
  };

  const handleStartPractice = (plan: WeaknessPlan) => {
    navigate(`/practice?subject=${plan.subject}`);
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate('/practice')} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2 className="text-h3" style={{ color: 'var(--color-ink)' }}>补弱计划</h2>
          <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>漏洞修复闭环 · 智能追踪掌握进度</p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <div className="card-feature text-center" style={{ padding: '16px' }}>
          <p className="text-h3" style={{ color: 'var(--color-ink)' }}>{plans.length}</p>
          <p className="text-micro mt-1" style={{ color: 'var(--color-steel)' }}>总计漏洞</p>
        </div>
        <div className="card-feature text-center" style={{ padding: '16px', backgroundColor: 'var(--card-tint-yellow)', borderColor: 'var(--card-tint-yellow-bold)' }}>
          <p className="text-h3" style={{ color: 'var(--color-warning)' }}>{dueCount}</p>
          <p className="text-micro mt-1" style={{ color: 'var(--color-warning)' }}>待复习</p>
        </div>
        <div className="card-feature text-center" style={{ padding: '16px', backgroundColor: 'var(--card-tint-sky)', borderColor: 'var(--color-link-blue)' }}>
          <p className="text-h3" style={{ color: 'var(--color-link-blue)' }}>{activeCount}</p>
          <p className="text-micro mt-1" style={{ color: 'var(--color-link-blue)' }}>修复中</p>
        </div>
        <div className="card-feature text-center" style={{ padding: '16px', backgroundColor: 'var(--card-tint-mint)', borderColor: 'var(--color-success)' }}>
          <p className="text-h3" style={{ color: 'var(--color-success)' }}>{masteredCount}</p>
          <p className="text-micro mt-1" style={{ color: 'var(--color-success)' }}>已掌握</p>
        </div>
      </div>

      <div className="card-feature" style={{ padding: '16px' }}>
        <p className="text-caption-bold mb-3 flex items-center gap-1.5" style={{ color: 'var(--color-slate)' }}>
          <TrendingUp size={12} /> 修复流程
        </p>
        <div className="flex items-center justify-between">
          {(['detected', 'learning', 'practicing', 'reviewing', 'mastered'] as RepairPhase[]).map((phase, i) => {
            const meta = REPAIR_PHASE_META[phase];
            return (
              <div key={phase} className="flex items-center gap-2 flex-1">
                <div className="flex flex-col items-center gap-1" style={{ opacity: phase === 'mastered' ? 0.4 : 1 }}>
                  <div className="w-10 h-10 rounded-md flex items-center justify-center text-lg border-2"
                    style={{
                      borderColor: phase === 'mastered' ? 'var(--color-hairline)' : 'var(--color-hairline-strong)',
                      backgroundColor: 'var(--color-surface)',
                    }}
                  >
                    {meta.icon}
                  </div>
                  <span className="text-micro" style={{ color: meta.color }}>{meta.label}</span>
                </div>
                {i < 4 && <div className="flex-1 h-px" style={{ backgroundColor: 'var(--color-hairline)' }} />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex gap-0.5 p-0.5 rounded-md" style={{ backgroundColor: 'var(--color-surface)' }}>
          {PHASE_TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setFilterPhase(tab.key)}
              className="px-3 py-1.5 rounded-sm text-caption-bold transition-all"
              style={{
                backgroundColor: filterPhase === tab.key ? 'var(--color-canvas)' : 'transparent',
                color: filterPhase === tab.key ? 'var(--color-ink)' : 'var(--color-steel)',
                boxShadow: filterPhase === tab.key ? 'var(--shadow-card)' : 'none',
              }}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setDueOnly(!dueOnly)}
          className="pill-tab"
          style={dueOnly ? { backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)', borderColor: 'var(--card-tint-yellow-bold)' } : undefined}
        >
          <AlertTriangle size={12} />
          待复习
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16" style={{ color: 'var(--color-steel)' }}>
          <p className="text-body-sm">加载中...</p>
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="card-feature flex flex-col items-center justify-center py-16">
          <Shield size={40} className="mb-3 opacity-30" style={{ color: 'var(--color-primary)' }} />
          <p className="text-body-sm-medium" style={{ color: 'var(--color-slate)' }}>
            {dueOnly ? '暂无待复习的弱项' : filterPhase !== 'all' ? '此阶段暂无弱项' : '暂无补弱计划'}
          </p>
          <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>
            {dueOnly
              ? '所有弱项都在掌握中，继续保持！'
              : '刷题答错后，系统会自动创建补弱计划'}
          </p>
          <button
            onClick={() => navigate('/practice')}
            className="btn-primary mt-4"
          >
            <Target size={14} /> 去刷题
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredPlans.map(plan => (
            <WeaknessPlanCard
              key={plan.id}
              plan={plan}
              onStartLearning={handleStartLearning}
              onStartPractice={handleStartPractice}
              onAdvancePhase={advancePhase}
            />
          ))}
        </div>
      )}
    </div>
  );
}
