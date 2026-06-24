import React from 'react';
import type { LastSessionSnapshot } from '../../types';

interface ResumePracticeCardProps {
  session: LastSessionSnapshot;
  subjectName: string;
  onResume: () => void;
  onAbandon: () => void;
}

function formatTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return '刚刚';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

export const ResumePracticeCard: React.FC<ResumePracticeCardProps> = ({
  session,
  subjectName,
  onResume,
  onAbandon,
}) => {
  const total = session.questions.length;
  const answeredCount = Object.keys(session.results).length;
  const current = Math.min(answeredCount, total);
  const timeAgo = formatTimeAgo(session.finishedAt);

  return (
    <div className="flex items-center justify-between gap-5 bg-[var(--color-canvas)] border border-[var(--card-tint-lavender)] rounded-2xl px-6 py-5">
      <div className="min-w-0">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-extrabold text-[var(--color-primary)] bg-[var(--card-tint-lavender)] mb-2">
          断点续练
        </span>
        <h3 className="text-base font-extrabold text-[var(--color-ink)]">
          继续上次练习：{subjectName} · 第 {Math.min(current + 1, total)} 题 / {total} 题
        </h3>
        <p className="text-body-sm text-[var(--color-steel)] mt-1">
          上次练习于 {timeAgo} 中断，点击继续从断点位置开始。
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={onAbandon}
          className="px-4 py-2.5 rounded-xl text-sm font-bold text-[var(--color-muted)] hover:text-[var(--color-steel)]"
        >
          放弃
        </button>
        <button
          onClick={onResume}
          className="px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-pressed)]"
        >
          继续练习 →
        </button>
      </div>
    </div>
  );
};
