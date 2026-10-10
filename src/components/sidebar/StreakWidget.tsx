/**
 * 连续打卡小组件 — 侧边栏紧凑版
 * 显示当前连续打卡天数 + 最近7天迷你日历
 */
import { cn } from '@/utils/cn';

interface StreakWidgetProps {
  currentStreak: number;
  maxStreak: number;
  lastSevenDays: boolean[];
  /** 今日是否已签到（true 时打卡按钮禁用态"已打卡"） */
  checkedInToday?: boolean;
  /** 手动打卡回调（无则不渲染按钮） */
  onCheckin?: () => void;
}

const DAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

export function StreakWidget({ currentStreak, maxStreak, lastSevenDays, checkedInToday, onCheckin }: StreakWidgetProps) {
  const isGolden = currentStreak >= 7;
  const todayDay = new Date().getDay();

  if (currentStreak === 0) {
    return (
      <div
        className="px-3 py-3 rounded-lg text-center"
        style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-hairline)' }}
      >
        <p className="text-caption mb-2" style={{ color: 'var(--color-steel)' }}>
          开始今天的学习吧
        </p>
        {onCheckin && (
          <button
            onClick={onCheckin}
            disabled={checkedInToday}
            className="w-full py-1.5 rounded-md text-caption font-medium transition-colors bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-50"
          >
            {checkedInToday ? '已打卡' : '打卡'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'px-3 py-3 rounded-lg transition-shadow',
        isGolden && 'shadow-[0_0_12px_rgba(234,179,8,0.2)]',
      )}
      style={{
        backgroundColor: 'var(--color-surface)',
        border: `1px solid ${isGolden ? 'rgba(234,179,8,0.3)' : 'var(--color-hairline)'}`,
      }}
    >
      {/* Streak number */}
      <div className="flex items-center justify-center gap-1.5 mb-1">
        <span className="text-xl">🔥</span>
        <span
          className={cn(
            'text-2xl font-bold tabular-nums',
            isGolden ? 'text-amber-500 dark:text-amber-400' : '',
          )}
          style={!isGolden ? { color: 'var(--color-ink)' } : undefined}
        >
          {currentStreak}
        </span>
      </div>

      {/* Label */}
      <p
        className="text-caption text-center mb-2"
        style={{ color: 'var(--color-steel)' }}
      >
        连续打卡 {currentStreak} 天
        {maxStreak > currentStreak && (
          <span className="ml-1 opacity-60">· 最长 {maxStreak}</span>
        )}
      </p>

      {/* Last 7 days mini calendar */}
      <div className="flex items-center justify-between gap-1">
        {lastSevenDays.map((checked, i) => (
          <div key={i} className="flex flex-col items-center gap-0.5">
            <div
              className={cn(
                'w-2 h-2 rounded-full transition-colors',
                checked
                  ? isGolden
                    ? 'bg-amber-400 dark:bg-amber-500'
                    : 'bg-green-500 dark:bg-green-400'
                  : 'bg-gray-200 dark:bg-gray-700',
              )}
            />
            <span
              className="text-[9px] leading-none"
              style={{ color: 'var(--color-steel)' }}
            >
              {DAY_LABELS[(i + todayDay) % 7]}
            </span>
          </div>
        ))}
      </div>

      {/* 手动打卡（仅提供回调时渲染） */}
      {onCheckin && (
        <button
          onClick={onCheckin}
          disabled={checkedInToday}
          className="mt-2 w-full py-1.5 rounded-md text-caption font-medium transition-colors bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-50"
        >
          {checkedInToday ? '已打卡' : '打卡'}
        </button>
      )}
    </div>
  );
}
