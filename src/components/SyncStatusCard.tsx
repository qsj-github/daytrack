import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  flushPendingSync,
  getSyncStats,
  retryFailedSync,
  type SyncStats,
} from '@/services/sync/practiceSync';
import { getLastPullAt, pullPracticeRecords } from '@/services/sync/practicePull';
import { flushPendingEntities, getEntitySyncStats, pullEntities } from '@/services/sync/entitySync';
import { syncMockExamResultsInBackground } from '@/services/mockExamResultService';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/utils/cn';

/** 相对时间文案：刚刚 / n 分钟前 / n 小时前 / n 天前（超 7 天显示日期） */
function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(ts).toLocaleDateString();
}

/**
 * 数据同步卡片：展示数据新鲜度（上次云端拉取时间）+ outbox 待同步/失败计数
 * （练习记录 + 可变学习实体两类）。登录后常驻；
 * 「立即同步」= 失败重试 + 冲刷 outbox（记录+实体） + 强制拉取云端（记录+实体） + 模考成绩同步。
 */
export function SyncStatusCard() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [entityStats, setEntityStats] = useState<SyncStats | null>(null);
  const [lastPullAt, setLastPullAt] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(() => {
    if (useAuthStore.getState().isAuthenticated) {
      getSyncStats()
        .then(setStats)
        .catch(() => setStats(null));
      getEntitySyncStats()
        .then(setEntityStats)
        .catch(() => setEntityStats(null));
      setLastPullAt(getLastPullAt());
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  if (!isAuthenticated) {
    return null;
  }

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      // failed 重置为 pending 并冲刷（无失败时等价于一次常规冲刷，同时重置退避窗口；
      // retryFailedSync 内含练习记录与实体两类 failed 的重置与实体冲刷）
      await retryFailedSync();
      await flushPendingSync();
      await flushPendingEntities();
      const pulled = await pullPracticeRecords({ force: true });
      const entityPulled = await pullEntities({ force: true });
      await syncMockExamResultsInBackground({ force: true });
      // pull 为 null 表示拉取未完成（被拦截或请求失败，静默容错），如实提示
      const ok = pulled !== null && entityPulled !== null;
      toast.success(ok ? '同步完成' : '同步未完成，请稍后重试');
    } catch {
      toast.error('同步失败，请稍后再试');
    } finally {
      setSyncing(false);
      refresh();
    }
  };

  const pending = stats?.pending ?? 0;
  const failed = stats?.failed ?? 0;
  const entityPending = entityStats?.pending ?? 0;
  const entityFailed = entityStats?.failed ?? 0;

  return (
    <div
      className={cn(
        'rounded-xl border p-4 flex items-center justify-between gap-3',
        'bg-[var(--color-surface)] border-[var(--color-hairline)]'
      )}
    >
      <div className="text-sm space-y-0.5">
        <p className="text-[var(--color-ink-muted)]">
          ☁️ 上次云端同步：{lastPullAt ? formatRelativeTime(lastPullAt) : '尚未同步'}
        </p>
        {pending > 0 && (
          <p className="text-[var(--color-ink-muted)]">
            ⏳ {pending} 条练习记录待同步（自动重试中）
          </p>
        )}
        {failed > 0 && (
          <p className="text-red-500">⚠️ {failed} 条记录同步失败</p>
        )}
        {entityPending > 0 && (
          <p className="text-[var(--color-ink-muted)]">
            ⏳ {entityPending} 项学习数据待同步（计划/笔记/标记）
          </p>
        )}
        {entityFailed > 0 && (
          <p className="text-red-500">⚠️ {entityFailed} 项学习数据同步失败</p>
        )}
      </div>
      <button
        onClick={handleSyncNow}
        disabled={syncing}
        className={cn(
          'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition',
          'bg-sky-500 text-white hover:bg-sky-600 disabled:opacity-50'
        )}
      >
        {syncing ? '同步中…' : '立即同步'}
      </button>
    </div>
  );
}
