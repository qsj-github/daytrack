import React from 'react';
import { getMasteryColor } from '@/utils/masteryColor';

export interface ChapterWeakness {
  name: string;
  correct: number;
  total: number;
}

interface ChapterWeaknessListProps {
  items: ChapterWeakness[];
}

export const ChapterWeaknessList: React.FC<ChapterWeaknessListProps> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div
      className="rounded-[18px] p-6"
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <div className="flex items-center justify-between mb-[18px]">
        <span className="text-sm font-extrabold" style={{ color: 'var(--color-ink)' }}>章节薄弱分析</span>
      </div>
      <div className="flex flex-col gap-2.5">
        {items.map((item, idx) => {
          const accuracy = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
          const color = getMasteryColor(accuracy);
          return (
            <div
              key={item.name}
              className="grid items-center gap-3.5 py-2.5"
              style={{
                gridTemplateColumns: '64px 1fr 44px 56px',
                borderBottom: idx === items.length - 1 ? 'none' : '1px solid var(--color-hairline)',
              }}
            >
              <span className="text-[13px] font-bold truncate" style={{ color: 'var(--color-ink)' }}>
                {item.name}
              </span>
              <div className="h-2 rounded-[4px] overflow-hidden" style={{ background: '#edf2f7' }}>
                <div
                  className="h-full rounded-[4px] transition-all"
                  style={{ width: `${accuracy}%`, background: color }}
                />
              </div>
              <span className="text-[13px] font-extrabold text-right font-mono" style={{ color }}>
                {accuracy}%
              </span>
              <span className="text-[11px] text-right font-mono" style={{ color: 'var(--color-muted)' }}>
                {item.correct} / {item.total}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
