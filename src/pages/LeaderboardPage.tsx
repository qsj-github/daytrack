/**
 * 排行榜页
 * 维度切换：刷题量 / 正确率 / 连续打卡
 * 每周一自动重置
 */
import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/utils/cn';
import {
  getLeaderboard,
  type LeaderboardEntry,
  type LeaderboardDimension,
} from '@/services/leaderboardService';

const DIMENSIONS: { key: LeaderboardDimension; label: string; unit: string }[] = [
  { key: 'questions', label: '刷题量', unit: '题' },
  { key: 'accuracy', label: '正确率', unit: '%' },
  { key: 'streak', label: '连续打卡', unit: '天' },
];

/** 奖牌 emoji */
function medal(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return '';
}

export default function LeaderboardPage() {
  const { currentUser } = useAuthStore();
  const [dimension, setDimension] = useState<LeaderboardDimension>('questions');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    const data = await getLeaderboard(currentUser.id, dimension, 20);
    setEntries(data);
    setLoading(false);
  }, [currentUser, dimension]);

  useEffect(() => {
    load();
  }, [load]);

  const dimInfo = DIMENSIONS.find((d) => d.key === dimension)!;
  const userEntry = entries.find((e) => e.isCurrentUser);
  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <h1 className="text-2xl font-bold">排行榜</h1>

      {/* 维度切换 */}
      <div className="flex gap-2">
        {DIMENSIONS.map((d) => (
          <button
            key={d.key}
            onClick={() => setDimension(d.key)}
            className={cn(
              'flex-1 rounded-lg py-2 text-sm font-medium transition',
              dimension === d.key
                ? 'bg-sky-500 text-white'
                : 'bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:bg-[var(--color-hairline)]'
            )}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* 每周重置提示 */}
      <p className="text-xs text-center text-[var(--color-ink-muted)]">
        每周一重置 · 当前周期本周
      </p>

      {loading ? (
        <div className="text-center py-12 text-[var(--color-ink-muted)]">加载中…</div>
      ) : (
        <>
          {/* 前三名 podium */}
          <div className="flex items-end justify-center gap-4 py-4">
            {[1, 0, 2].map((idx) => {
              const entry = top3[idx];
              if (!entry) return null;
              const heights = ['h-24', 'h-20', 'h-16'];
              return (
                <div key={entry.userId} className="flex flex-col items-center gap-1">
                  <span className="text-2xl">{entry.avatar}</span>
                  <span className="text-xs font-medium truncate max-w-[80px]">
                    {entry.isCurrentUser ? '我' : entry.nickname}
                  </span>
                  <span className="text-sm font-bold">
                    {entry.value}{dimInfo.unit}
                  </span>
                  <div
                    className={cn(
                      'w-16 rounded-t-lg flex items-center justify-center text-lg',
                      heights[idx],
                      idx === 0 ? 'bg-yellow-400/20' : idx === 1 ? 'bg-gray-300/20' : 'bg-orange-300/20'
                    )}
                  >
                    {medal(entry.rank)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 完整列表 */}
          <div
            className={cn(
              'rounded-xl border divide-y',
              'bg-[var(--color-surface)] border-[var(--color-hairline)] divide-[var(--color-hairline)]'
            )}
          >
            {rest.map((entry) => (
              <div
                key={entry.userId}
                className={cn(
                  'flex items-center gap-3 px-4 py-3',
                  entry.isCurrentUser && 'bg-sky-500/5'
                )}
              >
                <span className="w-8 text-center text-sm text-[var(--color-ink-muted)]">
                  {entry.rank}
                </span>
                <span className="text-lg">{entry.avatar}</span>
                <span className={cn('flex-1 text-sm', entry.isCurrentUser && 'font-semibold')}>
                  {entry.isCurrentUser ? '我' : entry.nickname}
                </span>
                <span className="text-sm font-medium tabular-nums">
                  {entry.value}{dimInfo.unit}
                </span>
              </div>
            ))}
          </div>

          {/* 当前用户排名摘要 */}
          {userEntry && userEntry.rank > 3 && (
            <div
              className={cn(
                'rounded-xl border p-4 flex items-center gap-3',
                'bg-sky-500/5 border-sky-500/20'
              )}
            >
              <span className="text-2xl">{userEntry.avatar}</span>
              <div className="flex-1">
                <p className="text-sm font-semibold">我的排名</p>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  第 {userEntry.rank} 名 · {userEntry.value}{dimInfo.unit}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
