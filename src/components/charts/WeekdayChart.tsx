/**
 * 每周规律图 — 周一至周日答题分布（纯 CSS 横向条形图）
 */
import { useMemo } from 'react';
import { cn } from '@/utils/cn';

interface WeekdayChartProps {
  data: number[]; // 7 elements, index 0=Mon ... 6=Sun
  className?: string;
}

const LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function WeekdayChart({ data, className }: WeekdayChartProps) {
  const max = useMemo(() => Math.max(...data, 1), [data]);
  const peakIndex = useMemo(() => data.indexOf(Math.max(...data)), [data]);

  return (
    <div className={cn('space-y-1.5', className)}>
      {data.map((count, idx) => {
        const pct = max > 0 ? (count / max) * 100 : 0;
        const isPeak = idx === peakIndex && count > 0;
        return (
          <div key={idx} className="flex items-center gap-2 text-xs">
            <span
              className="w-8 text-right flex-shrink-0"
              style={{ color: 'var(--color-steel)' }}
            >
              {LABELS[idx]}
            </span>
            <div
              className="flex-1 h-5 rounded-sm overflow-hidden"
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
              className="w-10 text-right flex-shrink-0 tabular-nums"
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
