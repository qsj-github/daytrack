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
          className="card-base px-4 py-3 flex flex-col gap-0.5"
        >
          <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{s.label}</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-h5" style={{ color: 'var(--color-ink)', fontWeight: 700 }}>{s.value}</span>
            {s.change && (
              <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{s.change}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
