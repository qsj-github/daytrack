import { useState } from 'react';
import { ChevronDown, ChevronUp, Target, BookOpen, TrendingUp } from 'lucide-react';
import type { WeaknessPlan } from '../types';
import { REPAIR_PHASE_META, ERROR_GENE_META } from '../types';
import { ErrorGeneBadge } from './ErrorGeneBadge';
import { cn } from '../utils/cn';

interface WeaknessPlanCardProps {
  plan: WeaknessPlan;
  onStartLearning?: (plan: WeaknessPlan) => void;
  onStartPractice?: (plan: WeaknessPlan) => void;
  onAdvancePhase?: (planId: string) => void;
}

export function WeaknessPlanCard({ plan, onStartLearning, onStartPractice, onAdvancePhase }: WeaknessPlanCardProps) {
  const [expanded, setExpanded] = useState(false);
  const phaseMeta = REPAIR_PHASE_META[plan.phase];
  const errorMeta = ERROR_GENE_META[plan.errorCategory];

  const masteryColor = plan.mastery < 30 ? 'bg-red-500' : plan.mastery < 70 ? 'bg-yellow-500' : 'bg-green-500';
  const canAdvance = plan.phase !== 'mastered';

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-md transition-all overflow-hidden">
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-lg">{errorMeta?.icon || '❓'}</span>
              <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                {plan.knowledgePoint}
              </h4>
            </div>
            <ErrorGeneBadge category={plan.errorCategory} size="sm" />
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all flex-shrink-0"
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-sm">{phaseMeta.icon}</span>
            <span className={cn('text-xs font-bold', phaseMeta.color)}>{phaseMeta.label}</span>
          </div>
          <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
            <div className={cn('h-full rounded-full transition-all duration-500', masteryColor)} style={{ width: `${plan.mastery}%` }} />
          </div>
          <span className="text-xs font-bold text-gray-500">{plan.mastery}%</span>
        </div>

        {expanded && (
          <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
            {plan.learningMaterial && (
              <div>
                <p className="text-[10px] font-bold text-gray-400 mb-1 flex items-center gap-1">
                  <BookOpen size={10} /> 推荐学习
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{plan.learningMaterial}</p>
              </div>
            )}

            {plan.practiceStrategy && (
              <div>
                <p className="text-[10px] font-bold text-gray-400 mb-1 flex items-center gap-1">
                  <TrendingUp size={10} /> 练习策略
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{plan.practiceStrategy}</p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-2 text-center">
                <p className="text-lg font-bold text-gray-700 dark:text-gray-300">{plan.practiceCount}</p>
                <p className="text-[10px] text-gray-400">已练习</p>
              </div>
              <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-2 text-center">
                <p className="text-lg font-bold text-green-600">{plan.correctCount}</p>
                <p className="text-[10px] text-gray-400">正确</p>
              </div>
              <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-2 text-center">
                <p className="text-lg font-bold text-gray-700 dark:text-gray-300">{plan.recordIds.length}</p>
                <p className="text-[10px] text-gray-400">错题数</p>
              </div>
            </div>

            {plan.nextReviewAt > Date.now() && plan.phase !== 'mastered' && (
              <p className="text-[10px] text-gray-400 text-center">
                下次复习: {new Date(plan.nextReviewAt).toLocaleDateString('zh-CN')}
              </p>
            )}

            <div className="flex gap-2">
              {plan.phase !== 'mastered' && (
                <>
                  {onStartLearning && (
                    <button
                      onClick={() => onStartLearning(plan)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all"
                    >
                      <BookOpen size={12} /> 学习
                    </button>
                  )}
                  {onStartPractice && (
                    <button
                      onClick={() => onStartPractice(plan)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-600 dark:text-yellow-400 text-xs font-bold rounded-xl hover:bg-yellow-100 dark:hover:bg-yellow-900/40 transition-all"
                    >
                      <Target size={12} /> 练习
                    </button>
                  )}
                  {onAdvancePhase && (
                    <button
                      onClick={() => onAdvancePhase(plan.id)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 text-xs font-bold rounded-xl hover:bg-purple-100 dark:hover:bg-purple-900/40 transition-all"
                    >
                      <TrendingUp size={12} /> 推进阶段
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
