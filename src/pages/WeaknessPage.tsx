import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, BookOpen, Target, TrendingUp, Filter, AlertTriangle, Sparkles } from 'lucide-react';
import { useWeaknessStore } from '../store/useWeaknessStore';
import { WeaknessPlanCard } from '../components/WeaknessPlanCard';
import { cn } from '../utils/cn';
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
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate(-1)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">补弱计划</h2>
          <p className="text-xs text-gray-400 mt-0.5">漏洞修复闭环 · 智能追踪掌握进度</p>
        </div>
      </div>

      {/* 概览统计 */}
      <div className="grid grid-cols-4 gap-3">
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-4 text-center">
          <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{plans.length}</p>
          <p className="text-[10px] text-gray-400 mt-1">总计漏洞</p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-900/10 rounded-2xl border border-amber-100 dark:border-amber-900/30 p-4 text-center">
          <p className="text-2xl font-black text-amber-600">{dueCount}</p>
          <p className="text-[10px] text-amber-500 mt-1">待复习</p>
        </div>
        <div className="bg-blue-50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-900/30 p-4 text-center">
          <p className="text-2xl font-black text-blue-600">{activeCount}</p>
          <p className="text-[10px] text-blue-500 mt-1">修复中</p>
        </div>
        <div className="bg-green-50 dark:bg-green-900/10 rounded-2xl border border-green-100 dark:border-green-900/30 p-4 text-center">
          <p className="text-2xl font-black text-green-600">{masteredCount}</p>
          <p className="text-[10px] text-green-500 mt-1">已掌握</p>
        </div>
      </div>

      {/* 修复闭环流程图 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5">
        <p className="text-xs font-bold text-gray-500 mb-3 flex items-center gap-1.5">
          <TrendingUp size={12} /> 修复流程
        </p>
        <div className="flex items-center justify-between">
          {(['detected', 'learning', 'practicing', 'reviewing', 'mastered'] as RepairPhase[]).map((phase, i) => {
            const meta = REPAIR_PHASE_META[phase];
            const hasAny = plans.some(p => p.phase === phase);
            return (
              <div key={phase} className="flex items-center gap-2 flex-1">
                <div className={cn(
                  'flex flex-col items-center gap-1',
                  hasAny ? 'opacity-100' : 'opacity-40'
                )}>
                  <div className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center text-lg border-2 transition-all',
                    phase === 'mastered'
                      ? 'border-green-500 bg-green-50 dark:bg-green-900/20'
                      : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800'
                  )}>
                    {meta.icon}
                  </div>
                  <span className={cn('text-[10px] font-bold', meta.color)}>{meta.label}</span>
                </div>
                {i < 4 && <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />}
              </div>
            );
          })}
        </div>
      </div>

      {/* 筛选栏 */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl">
          {PHASE_TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setFilterPhase(tab.key)}
              className={cn(
                'px-3 py-1.5 text-xs font-bold rounded-lg transition-all',
                filterPhase === tab.key
                  ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              )}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setDueOnly(!dueOnly)}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl transition-all',
            dueOnly
              ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-600'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-gray-700'
          )}
        >
          <AlertTriangle size={12} />
          待复习
        </button>
      </div>

      {/* 补弱计划列表 */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <p className="text-sm">加载中...</p>
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
          <Shield size={48} className="mb-3 opacity-50" />
          <p className="text-sm font-bold">
            {dueOnly ? '暂无待复习的弱项' : filterPhase !== 'all' ? '此阶段暂无弱项' : '暂无补弱计划'}
          </p>
          <p className="text-xs mt-1">
            {dueOnly
              ? '所有弱项都在掌握中，继续保持！'
              : '刷题答错后，系统会自动创建补弱计划'}
          </p>
          <button
            onClick={() => navigate('/practice')}
            className="mt-4 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all flex items-center gap-2"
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
