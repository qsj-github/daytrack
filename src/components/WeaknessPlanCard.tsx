import { useState } from 'react';
import { ChevronDown, ChevronUp, Target, BookOpen, TrendingUp } from 'lucide-react';
import type { WeaknessPlan } from '../types';
import { REPAIR_PHASE_META, ERROR_GENE_META } from '@/constants/errorGene';
import { ErrorGeneBadge } from './ErrorGeneBadge';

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
    <div className="card-base" style={{ padding: '16px' }}>
      <div className="space-y-3">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-lg">{errorMeta?.icon || '❓'}</span>
              <h4 className="text-body-sm-medium truncate" style={{ color: 'var(--color-ink)' }}>
                {plan.knowledgePoint}
              </h4>
            </div>
            <ErrorGeneBadge category={plan.errorCategory} size="sm" />
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 rounded-md transition-colors flex-shrink-0"
            style={{ color: 'var(--color-steel)' }}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-body-sm">{phaseMeta.icon}</span>
            <span className="text-caption-bold" style={{ color: phaseMeta.color }}>{phaseMeta.label}</span>
          </div>
          <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
            <div className="h-full rounded-full transition-all duration-500" style={{
              width: `${plan.mastery}%`,
              backgroundColor: plan.mastery < 30 ? 'var(--color-error)' : plan.mastery < 70 ? 'var(--color-warning)' : 'var(--color-success)',
            }} />
          </div>
          <span className="text-caption-bold" style={{ color: 'var(--color-slate)' }}>{plan.mastery}%</span>
        </div>

        {expanded && (
          <div className="space-y-3 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            {plan.learningMaterial && (
              <div>
                <p className="text-caption-bold mb-1 flex items-center gap-1" style={{ color: 'var(--color-steel)' }}>
                  <BookOpen size={10} /> 推荐学习
                </p>
                <p className="text-body-sm leading-relaxed" style={{ color: 'var(--color-charcoal)' }}>{plan.learningMaterial}</p>
              </div>
            )}

            {plan.practiceStrategy && (
              <div>
                <p className="text-caption-bold mb-1 flex items-center gap-1" style={{ color: 'var(--color-steel)' }}>
                  <TrendingUp size={10} /> 练习策略
                </p>
                <p className="text-body-sm leading-relaxed" style={{ color: 'var(--color-charcoal)' }}>{plan.practiceStrategy}</p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md p-2 text-center" style={{ backgroundColor: 'var(--color-surface)' }}>
                <p className="text-body-md-medium" style={{ color: 'var(--color-charcoal)' }}>{plan.practiceCount}</p>
                <p className="text-micro" style={{ color: 'var(--color-steel)' }}>已练习</p>
              </div>
              <div className="rounded-md p-2 text-center" style={{ backgroundColor: 'var(--card-tint-mint)' }}>
                <p className="text-body-md-medium" style={{ color: 'var(--color-success)' }}>{plan.correctCount}</p>
                <p className="text-micro" style={{ color: 'var(--color-success)' }}>正确</p>
              </div>
              <div className="rounded-md p-2 text-center" style={{ backgroundColor: 'var(--color-surface)' }}>
                <p className="text-body-md-medium" style={{ color: 'var(--color-charcoal)' }}>{plan.recordIds.length}</p>
                <p className="text-micro" style={{ color: 'var(--color-steel)' }}>错题数</p>
              </div>
            </div>

            {plan.nextReviewAt > Date.now() && plan.phase !== 'mastered' && (
              <p className="text-caption text-center" style={{ color: 'var(--color-steel)' }}>
                下次复习: {new Date(plan.nextReviewAt).toLocaleDateString('zh-CN')}
              </p>
            )}

            <div className="flex gap-2">
              {plan.phase !== 'mastered' && (
                <>
                  {onStartLearning && (
                    <button
                      onClick={() => onStartLearning(plan)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-caption-bold transition-all"
                      style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
                    >
                      <BookOpen size={12} /> 学习
                    </button>
                  )}
                  {onStartPractice && (
                    <button
                      onClick={() => onStartPractice(plan)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-caption-bold transition-all"
                      style={{ backgroundColor: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' }}
                    >
                      <Target size={12} /> 练习
                    </button>
                  )}
                  {onAdvancePhase && (
                    <button
                      onClick={() => onAdvancePhase(plan.id)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-caption-bold transition-all"
                      style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary-deep)' }}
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
