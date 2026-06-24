import React from 'react';

export interface TrainingAction {
  id: string;
  icon: string;
  iconBg: string;
  title: string;
  badge?: string;
  badgeColor?: string;
  description: string;
  buttonText: string;
  buttonVariant?: 'primary' | 'secondary';
  onClick: () => void;
}

interface TrainingActionCardProps {
  action: TrainingAction;
}

export const TrainingActionCard: React.FC<TrainingActionCardProps> = ({ action }) => {
  return (
    <div className="group flex flex-col gap-2.5 border border-[var(--color-hairline)] rounded-2xl p-5 transition-all hover:border-[var(--color-primary)] hover:shadow-[var(--shadow-card-hover)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center text-base"
            style={{ backgroundColor: action.iconBg }}
          >
            {action.icon}
          </div>
          <span className="text-sm font-black text-[var(--color-ink)]">{action.title}</span>
        </div>
        {action.badge && (
          <span
            className="px-2 py-0.5 rounded-full text-xs font-black font-mono"
            style={{
              backgroundColor: action.badgeColor ? `${action.badgeColor}20` : 'var(--card-tint-rose)',
              color: action.badgeColor || 'var(--color-error)',
            }}
          >
            {action.badge}
          </span>
        )}
      </div>

      <p className="text-xs text-[var(--color-steel)] leading-relaxed">{action.description}</p>

      <button
        onClick={action.onClick}
        className={`self-start mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
          action.buttonVariant === 'primary'
            ? 'bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-pressed)]'
            : 'border border-[var(--color-hairline-strong)] text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
        }`}
      >
        {action.buttonText} →
      </button>
    </div>
  );
};
