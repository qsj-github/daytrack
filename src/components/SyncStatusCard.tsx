import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  flushPendingSync,
  getSyncStats,
  retryFailedSync,
  type SyncStats,
} from '@/services/sync/practiceSync';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/utils/cn';

/**
 * 数据同步状态卡片:展示本地→服务器的 outbox 待同步/失败计数。
 * 有积压或失败时才显示;失败支持手动重试(重置为 pending 并立即冲刷)。
 */
export function SyncStatusCard() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [retrying, setRetrying] = useState(false);

  const refresh = useCallback(() => {
    if (useAuthStore.getState().isAuthenticated) {
      getSyncStats()
        .then(setStats)
        .catch(() => setStats(null));
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  if (!isAuthenticated || !stats || (stats.pending === 0 && stats.failed === 0)) {
    return null;
  }

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryFailedSync();
      await flushPendingSync();
      toast.success('已重新提交同步');
    } catch {
      toast.error('重试失败，请稍后再试');
    } finally {
      setRetrying(false);
      refresh();
    }
  };

  return (
    <div
      className={cn(
        'rounded-xl border p-4 flex items-center justify-between gap-3',
        'bg-[var(--color-surface)] border-[var(--color-hairline)]'
      )}
    >
      <div className="text-sm space-y-0.5">
        {stats.pending > 0 && (
          <p className="text-[var(--color-ink-muted)]">
            ⏳ {stats.pending} 条练习记录待同步（自动重试中）
          </p>
        )}
        {stats.failed > 0 && (
          <p className="text-red-500">⚠️ {stats.failed} 条记录同步失败</p>
        )}
      </div>
      {stats.failed > 0 && (
        <button
          onClick={handleRetry}
          disabled={retrying}
          className={cn(
            'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition',
            'bg-sky-500 text-white hover:bg-sky-600 disabled:opacity-50'
          )}
        >
          {retrying ? '重试中…' : '重试同步'}
        </button>
      )}
    </div>
  );
}
