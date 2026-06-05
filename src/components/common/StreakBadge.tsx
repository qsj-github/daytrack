/**
 * 连续学习天数徽章
 * 显示当前连续签到 + 最大连续，带火焰动效
 */
import { cn } from '@/utils/cn';

interface StreakBadgeProps {
  currentStreak: number;
  maxStreak: number;
  className?: string;
}

export function StreakBadge({ currentStreak, maxStreak, className }: StreakBadgeProps) {
  const isActive = currentStreak > 0;

  return (
    <div className={cn(
      'flex items-center gap-3 px-4 py-3 rounded-xl',
      'bg-gradient-to-r from-orange-500/10 to-red-500/10',
      'border border-orange-200/50 dark:border-orange-800/30',
      className,
    )}>
      {/* 火焰图标 */}
      <div className={cn(
        'text-3xl transition-transform',
        isActive && 'animate-bounce',
      )}>
        🔥
      </div>

      <div className="flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-bold text-orange-600 dark:text-orange-400">
            {currentStreak}
          </span>
          <span className="text-xs text-gray-500">天</span>
        </div>
        <div className="text-xs text-gray-500">
          连续学习
          {maxStreak > currentStreak && (
            <span className="ml-2 text-gray-400">· 最长 {maxStreak} 天</span>
          )}
        </div>
      </div>

      {/* 状态指示 */}
      {isActive && (
        <div className="flex -space-x-1">
          {Array.from({ length: Math.min(currentStreak, 5) }, (_, i) => (
            <span
              key={i}
              className="w-2 h-2 rounded-full bg-orange-400"
              style={{ opacity: 1 - i * 0.15 }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
