/**
 * GitHub 风格学习热力图
 * 显示最近 N 天的每日学习强度
 */
import { useMemo } from 'react';
import type { HeatmapDay } from '@/services/statsService';
import { cn } from '@/utils/cn';

interface ActivityHeatmapProps {
  data: HeatmapDay[];
  className?: string;
}

const LEVEL_COLORS = [
  'bg-gray-100 dark:bg-gray-800',     // 0: 无
  'bg-sky-200 dark:bg-sky-900/60',     // 1: 少
  'bg-sky-400 dark:bg-sky-700',        // 2: 中
  'bg-sky-500 dark:bg-sky-600',        // 3: 多
  'bg-sky-700 dark:bg-sky-400',        // 4: 很多
];

const MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

export function ActivityHeatmap({ data, className }: ActivityHeatmapProps) {
  // 按周分组（7天一组）
  const weeks = useMemo(() => {
    const result: HeatmapDay[][] = [];
    let currentWeek: HeatmapDay[] = [];

    for (const day of data) {
      const d = new Date(day.date);
      const dow = d.getDay(); // 0=Sun
      if (currentWeek.length === 0 && dow !== 0) {
        // 填充周初空位
        for (let i = 0; i < dow; i++) {
          currentWeek.push({ date: '', count: -1 });
        }
      }
      currentWeek.push(day);
      if (currentWeek.length === 7) {
        result.push(currentWeek);
        currentWeek = [];
      }
    }
    if (currentWeek.length > 0) {
      // 填充周末空位
      while (currentWeek.length < 7) {
        currentWeek.push({ date: '', count: -1 });
      }
      result.push(currentWeek);
    }
    return result;
  }, [data]);

  // 月份标签
  const monthPositions = useMemo(() => {
    const positions: { label: string; index: number }[] = [];
    let lastMonth = -1;
    weeks.forEach((week, i) => {
      const firstValid = week.find(d => d.date);
      if (firstValid) {
        const m = new Date(firstValid.date).getMonth();
        if (m !== lastMonth) {
          positions.push({ label: MONTH_LABELS[m], index: i });
          lastMonth = m;
        }
      }
    });
    return positions;
  }, [weeks]);

  return (
    <div className={cn('overflow-x-auto', className)}>
      <div className="inline-block min-w-[700px]">
        {/* 月份标签 */}
        <div className="flex ml-8 mb-1">
          {monthPositions.map((mp, i) => (
            <div
              key={i}
              className="text-[10px] text-gray-400 absolute"
              style={{ left: `${8 + mp.index * 14}px` }}
            >
              {mp.label}
            </div>
          ))}
        </div>

        {/* 热力图主体 */}
        <div className="flex gap-0.5">
          {/* 星期标签 */}
          <div className="flex flex-col gap-0.5 mr-1 text-[10px] text-gray-400">
            {['', '一', '', '三', '', '五', ''].map((d, i) => (
              <div key={i} className="h-[14px] flex items-center">{d}</div>
            ))}
          </div>

          {/* 周列 */}
          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-0.5">
              {week.map((day, di) => (
                <div
                  key={di}
                  className={cn(
                    'w-[14px] h-[14px] rounded-[3px] transition-colors',
                    day.count === -1 ? 'bg-transparent' : LEVEL_COLORS[day.count] ?? LEVEL_COLORS[0],
                  )}
                  title={day.date ? `${day.date}: ${['无', '少', '中', '多', '很多'][day.count] ?? '无'}` : undefined}
                />
              ))}
            </div>
          ))}
        </div>

        {/* 图例 */}
        <div className="flex items-center gap-1 mt-2 ml-8 text-[10px] text-gray-400">
          <span>少</span>
          {LEVEL_COLORS.map((c, i) => (
            <div key={i} className={cn('w-[14px] h-[14px] rounded-[3px]', c)} />
          ))}
          <span>多</span>
        </div>
      </div>
    </div>
  );
}
