/**
 * 学习节奏图 — 每小时答题分布（纯 CSS 横向条形图）
 */
import { useMemo } from 'react';
import { cn } from '@/utils/cn';

interface StudyRhythmChartProps {
  data: number[]; // 24 elements, index = hour
  className?: string;
}

export function StudyRhythmChart({ data, className }: StudyRhythmChartProps) {
  const max = useMemo(() => Math.max(...data, 1), [data]);
  const peakIndex = useMemo(() => data.indexOf(Math.max(...data)), [data]);

  return (
    <div className={cn('space-y-1', className)}>
      {data.map((count, hour) => {
        const pct = max > 0 ? (count / max) * 100 : 0;
        const isPeak = hour === peakIndex && count > 0;
        return (
          <div key={hour} className="flex items-center gap-2 text-xs">
            <span
              className="w-10 text-right flex-shrink-0 tabular-nums"
              style={{ color: 'var(--color-steel)' }}
            >
              {String(hour).padStart(2, '0')}:00
            </span>
            <div
              className="flex-1 h-4 rounded-sm overflow-hidden"
              style={{ backgroundColor: 'var(--color-hairline)' }}
            >
              <div
                className={cn(
                  'h-full rounded-sm transition-all duration-500',
                  isPeak
                    ? 'bg-[var(--color-primary)]'
                    : 'bg-gray-400 dark:bg-gray-600',
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span
              className="w-8 text-right flex-shrink-0 tabular-nums"
              style={{ color: isPeak ? 'var(--color-primary)' : 'var(--color-steel)' }}
            >
              {count}
            </span>
          </div>
        );
      })}
    </div>
  );
}
