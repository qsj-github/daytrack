import React from 'react';
import { Play, X } from 'lucide-react';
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
  const progress = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  return (
    <div className="pixel-card pixel-card-accent px-5 py-4 flex items-center justify-between gap-5 mb-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="pixel-badge pixel-badge-primary">断点续练</span>
          <span className="text-xs" style={{ color: 'var(--color-muted)' }}>· {timeAgo}</span>
        </div>
        <h3 className="text-sm font-bold mb-2" style={{ color: 'var(--color-ink)' }}>
          继续上次练习 · {subjectName} · 第 {Math.min(current + 1, total)} / {total} 题
        </h3>
        <div className="pixel-progress" style={{ maxWidth: 240 }}>
          <div className="pixel-progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button onClick={onAbandon} className="pixel-btn pixel-btn-ghost">
          <X size={13} />
          放弃
        </button>
        <button onClick={onResume} className="pixel-btn pixel-btn-primary">
          <Play size={13} />
          继续
        </button>
      </div>
    </div>
  );
};
