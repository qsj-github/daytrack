import React from 'react';
import { RotateCcw, Target, Flag, Clock, ArrowRight } from 'lucide-react';

export type TrainingActionIcon = 'wrong' | 'weak' | 'bookmark' | 'mock';

export interface TrainingAction {
  id: string;
  icon: TrainingActionIcon;
  title: string;
  badge?: string;
  badgeColor?: string;
  description: string;
  buttonText: string;
  buttonVariant?: 'primary' | 'secondary';
  onClick: () => void;
}

const ICON_MAP: Record<TrainingActionIcon, { component: typeof RotateCcw; color: string }> = {
  wrong: { component: RotateCcw, color: 'var(--color-error)' },
  weak: { component: Target, color: 'var(--color-primary)' },
  bookmark: { component: Flag, color: 'var(--color-success)' },
  mock: { component: Clock, color: 'var(--color-primary)' },
};

interface TrainingActionCardProps {
  action: TrainingAction;
}

export const TrainingActionCard: React.FC<TrainingActionCardProps> = ({ action }) => {
  const { component: Icon, color } = ICON_MAP[action.icon] ?? ICON_MAP.wrong;
  const isPrimary = action.buttonVariant === 'primary';
  const isWrong = action.icon === 'wrong';

  return (
    <div
      className="flex flex-col gap-3 p-4"
      style={{
        background: isWrong ? 'var(--color-error-soft)' : 'var(--color-canvas)',
        border: `2px solid ${isWrong ? 'var(--color-error)' : 'var(--color-hairline)'}`,
        borderRadius: 2,
        boxShadow: '3px 3px 0 0 var(--pixel-shadow-color, rgba(42,42,58,0.85))',
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon size={16} style={{ color }} />
          <span className="text-[15px] font-bold" style={{ color: isWrong ? 'var(--color-error)' : 'var(--color-ink)' }}>
            {action.title}
          </span>
        </div>
        {action.badge && (
          <span
            className="pixel-badge"
            style={{ background: action.badgeColor || color, color: '#fff', borderColor: action.badgeColor || color }}
          >
            {action.badge}
          </span>
        )}
      </div>

      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)', minHeight: 36 }}>{action.description}</p>

      <button
        onClick={action.onClick}
        className={isPrimary ? 'pixel-btn pixel-btn-primary w-full' : 'pixel-btn w-full'}
      >
        {action.buttonText}
        <ArrowRight size={12} />
      </button>
    </div>
  );
};
