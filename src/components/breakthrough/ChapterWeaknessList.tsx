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
    <div className="mt-5">
      <div className="text-base font-bold mb-4" style={{ color: 'var(--color-ink)' }}>章节薄弱分析</div>
      <div className="pixel-list flex flex-col">
        {items.map((item, idx) => {
          const accuracy = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
          const color = getMasteryColor(accuracy);
          return (
            <div
              key={item.name}
              className="flex items-center justify-between gap-4 py-3 px-2"
              style={{ borderBottom: idx === items.length - 1 ? 'none' : '2px dashed var(--color-hairline-soft)' }}
            >
              <span className="text-[15px] font-medium" style={{ color: 'var(--color-ink)' }}>
                {item.name}
              </span>
              <div className="flex items-center gap-4">
                <div className="pixel-progress" style={{ width: 128, height: 8 }}>
                  <div className="pixel-progress-fill" style={{ width: `${accuracy}%`, background: color }} />
                </div>
                <span className="text-[15px] font-bold w-10 text-right" style={{ color }}>
                  {accuracy}%
                </span>
                <span className="text-xs w-16 text-right" style={{ color: 'var(--color-muted)' }}>
                  {item.correct} / {item.total}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
