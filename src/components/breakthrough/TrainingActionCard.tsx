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

const ICON_MAP: Record<TrainingActionIcon, { component: typeof RotateCcw; bg: string; color: string }> = {
  wrong: { component: RotateCcw, bg: 'var(--color-error-soft)', color: 'var(--color-error)' },
  weak: { component: Target, bg: 'var(--color-primary-light)', color: 'var(--color-primary)' },
  bookmark: { component: Flag, bg: 'var(--accent-cream)', color: 'var(--color-warning)' },
  mock: { component: Clock, bg: 'var(--color-success-soft)', color: 'var(--color-success)' },
};

interface TrainingActionCardProps {
  action: TrainingAction;
}

export const TrainingActionCard: React.FC<TrainingActionCardProps> = ({ action }) => {
  const { component: Icon, bg, color } = ICON_MAP[action.icon] ?? ICON_MAP.wrong;
  const isPrimary = action.buttonVariant === 'primary';

  return (
    <div
      className="flex flex-col gap-2.5 p-[18px] rounded-[14px] transition-all"
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-[9px] flex items-center justify-center"
            style={{ background: bg }}
          >
            <Icon size={16} style={{ color }} />
          </div>
          <span className="text-sm font-extrabold" style={{ color: 'var(--color-ink)' }}>{action.title}</span>
        </div>
        {action.badge && (
          <span
            className="text-[11px] font-extrabold px-2 py-[3px] rounded-[12px] font-mono"
            style={{ background: bg, color }}
          >
            {action.badge}
          </span>
        )}
      </div>

      <p className="text-xs leading-[1.6]" style={{ color: 'var(--color-steel)' }}>{action.description}</p>

      <button
        onClick={action.onClick}
        className="self-start inline-flex items-center gap-1.5 px-3.5 py-[7px] rounded-[8px] text-xs font-bold mt-1 transition-colors"
        style={
          isPrimary
            ? { background: 'var(--color-primary)', color: '#fff', border: '1px solid var(--color-primary)' }
            : { background: 'var(--color-canvas)', color: 'var(--color-ink)', border: '1px solid var(--color-hairline-strong)' }
        }
      >
        {action.buttonText}
        <ArrowRight size={12} />
      </button>
    </div>
  );
};
