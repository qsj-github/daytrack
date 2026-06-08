import { useMemo } from 'react';
import { Link2, X } from 'lucide-react';
import { useWrongNoteStore } from '../store/useWrongNoteStore';
import { ERROR_GENE_META, REPAIR_PHASE_META } from '@/constants/errorGene';

interface WeaknessLinkerProps {
  linkedIds: string[];
  onLink: (planId: string) => void;
  onUnlink: (planId: string) => void;
}

export function WeaknessLinker({ linkedIds, onLink, onUnlink }: WeaknessLinkerProps) {
  const plans = useWrongNoteStore((s) => s.plans);
  const linkedSet = useMemo(() => new Set(linkedIds), [linkedIds]);

  const linkedPlans = useMemo(() =>
    plans.filter((p) => linkedSet.has(p.id)),
  [plans, linkedSet]);

  const available = useMemo(() =>
    plans.filter((p) => !linkedSet.has(p.id) && p.phase !== 'mastered'),
  [plans, linkedSet]);

  return (
    <div className="space-y-3">
      <p className="text-caption-bold" style={{ color: 'var(--color-steel)' }}>关联补弱计划</p>

      {linkedPlans.length > 0 && (
        <div className="space-y-1.5">
          {linkedPlans.map((plan) => {
            const errorMeta = ERROR_GENE_META[plan.errorCategory];
            const phaseMeta = REPAIR_PHASE_META[plan.phase];
            return (
              <div
                key={plan.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-md"
                style={{ backgroundColor: 'var(--card-tint-lavender)' }}
              >
                <span className="text-sm">{errorMeta?.icon || '❓'}</span>
                <span className="text-caption-bold flex-1 truncate" style={{ color: 'var(--color-primary-deep)' }}>
                  {plan.knowledgePoint}
                </span>
                <span className="text-micro" style={{ color: phaseMeta.color }}>{phaseMeta.label}</span>
                <button onClick={() => onUnlink(plan.id)} className="hover:opacity-70" style={{ color: 'var(--color-steel)' }}>
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {available.length > 0 && (
        <div className="max-h-40 overflow-y-auto space-y-1 rounded-md p-2" style={{ backgroundColor: 'var(--color-surface)' }}>
          {available.map((plan) => {
            const errorMeta = ERROR_GENE_META[plan.errorCategory];
            return (
              <button
                key={plan.id}
                onClick={() => onLink(plan.id)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition-colors hover:opacity-80"
                style={{ color: 'var(--color-ink)' }}
              >
                <Link2 size={12} style={{ color: 'var(--color-steel)' }} />
                <span className="text-sm">{errorMeta?.icon || '❓'}</span>
                <span className="text-caption truncate">{plan.knowledgePoint}</span>
                <span className="text-micro ml-auto" style={{ color: 'var(--color-steel)' }}>{plan.mastery}%</span>
              </button>
            );
          })}
        </div>
      )}

      {available.length === 0 && linkedPlans.length === 0 && (
        <p className="text-caption text-center py-3" style={{ color: 'var(--color-steel)' }}>
          暂无补弱计划
        </p>
      )}
    </div>
  );
}
