/**
 * 个人资料页
 * 目标院校、考试日期（倒计时）、每日刷题目标
 */
import { useState, useEffect } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/utils/cn';
import { getStudySummary } from '@/services/statsService';
import { SyncStatusCard } from '@/components/SyncStatusCard';

/** 计算剩余天数 */
function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

/** 倒计时色阶 */
function countdownColor(days: number): string {
  if (days <= 0) return 'text-red-600 dark:text-red-400';
  if (days <= 30) return 'text-red-600 dark:text-red-400';
  if (days <= 90) return 'text-orange-500 dark:text-orange-400';
  return 'text-sky-600 dark:text-sky-400';
}

export default function ProfilePage() {
  const { currentUser, updateProfile } = useAuthStore();
  const profile = currentUser?.profile;

  const [school, setSchool] = useState(profile?.targetSchool ?? '');
  const [examDate, setExamDate] = useState(profile?.examDate ?? '');
  const [dailyGoal, setDailyGoal] = useState(profile?.dailyGoalCount ?? 30);
  const [saving, setSaving] = useState(false);
  const [todayCount, setTodayCount] = useState(0);

  useEffect(() => {
    if (currentUser) {
      getStudySummary(currentUser.id).then((s) => setTodayCount(s.todayCount));
    }
  }, [currentUser]);

  const days = examDate ? daysUntil(examDate) : null;
  const goalProgress = dailyGoal > 0 ? Math.min(todayCount / dailyGoal, 1) : 0;

  const handleSave = async () => {
    setSaving(true);
    await updateProfile({
      targetSchool: school || undefined,
      examDate: examDate || undefined,
      dailyGoalCount: dailyGoal || undefined,
    });
    setSaving(false);
  };

  const hasChanges =
    (school || '') !== (profile?.targetSchool ?? '') ||
    (examDate || '') !== (profile?.examDate ?? '') ||
    dailyGoal !== (profile?.dailyGoalCount ?? 30);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">个人资料</h1>

      {/* 考试倒计时 */}
      {days !== null && days > 0 && (
        <div
          className={cn(
            'rounded-xl border p-6 text-center',
            'bg-[var(--color-surface)] border-[var(--color-hairline)]'
          )}
        >
          <p className="text-sm text-[var(--color-ink-muted)] mb-1">
            {school ? `${school} · ` : ''}距离考试还有
          </p>
          <p className={cn('text-5xl font-bold tabular-nums', countdownColor(days))}>
            {days}
          </p>
          <p className="text-sm text-[var(--color-ink-muted)] mt-1">天</p>
          {days <= 30 && (
            <p className="text-xs text-red-500 mt-2">冲刺阶段，加油！</p>
          )}
        </div>
      )}

      {/* 每日目标进度 */}
      <div
        className={cn(
          'rounded-xl border p-5',
          'bg-[var(--color-surface)] border-[var(--color-hairline)]'
        )}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium">今日刷题目标</h3>
          <span className="text-xs text-[var(--color-ink-muted)]">
            {todayCount} / {dailyGoal} 题
          </span>
        </div>
        <div className="h-3 rounded-full bg-[var(--color-hairline-soft)] overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500',
              goalProgress >= 1
                ? 'bg-emerald-500'
                : goalProgress >= 0.5
                  ? 'bg-sky-500'
                  : 'bg-orange-400'
            )}
            style={{ width: `${Math.min(goalProgress * 100, 100)}%` }}
          />
        </div>
        {goalProgress >= 1 && (
          <p className="text-xs text-emerald-500 mt-2">🎉 今日目标已达成！</p>
        )}
      </div>

      {/* 数据同步状态 */}
      <SyncStatusCard />

      {/* 资料表单 */}
      <div
        className={cn(
          'rounded-xl border p-5 space-y-4',
          'bg-[var(--color-surface)] border-[var(--color-hairline)]'
        )}
      >
        <h3 className="text-sm font-medium">编辑资料</h3>

        <label className="block">
          <span className="text-xs text-[var(--color-ink-muted)]">目标院校</span>
          <input
            type="text"
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            placeholder="如：清华大学"
            className={cn(
              'mt-1 w-full rounded-lg border px-3 py-2 text-sm',
              'bg-transparent border-[var(--color-hairline)]',
              'focus:outline-none focus:ring-2 focus:ring-sky-500/50'
            )}
          />
        </label>

        <label className="block">
          <span className="text-xs text-[var(--color-ink-muted)]">考试日期</span>
          <input
            type="date"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className={cn(
              'mt-1 w-full rounded-lg border px-3 py-2 text-sm',
              'bg-transparent border-[var(--color-hairline)]',
              'focus:outline-none focus:ring-2 focus:ring-sky-500/50'
            )}
          />
        </label>

        <label className="block">
          <span className="text-xs text-[var(--color-ink-muted)]">
            每日刷题目标（题数）
          </span>
          <input
            type="number"
            min={5}
            max={200}
            step={5}
            value={dailyGoal}
            onChange={(e) => setDailyGoal(Number(e.target.value))}
            className={cn(
              'mt-1 w-full rounded-lg border px-3 py-2 text-sm',
              'bg-transparent border-[var(--color-hairline)]',
              'focus:outline-none focus:ring-2 focus:ring-sky-500/50'
            )}
          />
        </label>

        <button
          onClick={handleSave}
          disabled={!hasChanges || saving}
          className={cn(
            'w-full rounded-lg px-4 py-2 text-sm font-medium transition',
            hasChanges
              ? 'bg-sky-500 text-white hover:bg-sky-600'
              : 'bg-[var(--color-hairline)] text-[var(--color-ink-muted)] cursor-not-allowed'
          )}
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </div>
  );
}
