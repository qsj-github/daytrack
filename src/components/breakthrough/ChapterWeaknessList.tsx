import React from 'react';

export interface ChapterWeakness {
  name: string;
  correct: number;
  total: number;
}

interface ChapterWeaknessListProps {
  items: ChapterWeakness[];
}

function getAccuracyColor(accuracy: number): string {
  if (accuracy < 0.5) return 'var(--color-error)';
  if (accuracy < 0.7) return 'var(--color-warning)';
  return 'var(--color-success)';
}

export const ChapterWeaknessList: React.FC<ChapterWeaknessListProps> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div className="bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-2xl p-6">
      <h3 className="text-sm font-black text-[var(--color-ink)] mb-4">章节薄弱分析</h3>
      <div className="flex flex-col gap-2.5">
        {items.map((item) => {
          const accuracy = item.total > 0 ? item.correct / item.total : 0;
          const color = getAccuracyColor(accuracy);
          return (
            <div key={item.name} className="grid grid-cols-[64px_1fr_48px_56px] items-center gap-3.5 py-2 border-b border-[var(--color-hairline)] last:border-0 last:pb-0 first:pt-0">
              <span className="text-sm font-black text-[var(--color-ink)] truncate">{item.name}</span>
              <div className="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.round(accuracy * 100)}%`, backgroundColor: color }}
                />
              </div>
              <span className="text-sm font-black font-mono text-right" style={{ color }}>
                {Math.round(accuracy * 100)}%
              </span>
              <span className="text-xs text-[var(--color-muted)] font-mono text-right">
                {item.correct} / {item.total}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
