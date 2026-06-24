import React from 'react';

export interface CompactStat {
  label: string;
  value: string | number;
  change?: string;
}

interface CompactStatRowProps {
  stats: CompactStat[];
}

export const CompactStatRow: React.FC<CompactStatRowProps> = ({ stats }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {stats.map((s) => (
        <div
          key={s.label}
          className="bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-xl px-4 py-3"
        >
          <p className="text-xs text-[var(--color-steel)] mb-0.5">{s.label}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-black text-[var(--color-ink)]">{s.value}</span>
            {s.change && (
              <span className="text-xs font-bold text-[var(--color-success)]">{s.change}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
