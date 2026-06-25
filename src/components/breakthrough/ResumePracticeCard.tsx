import React from 'react';
import { Zap, ArrowRight } from 'lucide-react';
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
    <div
      className="flex items-center justify-between gap-5 rounded-[16px] px-[22px] py-[18px]"
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-primary-soft)',
      }}
    >
      <div className="min-w-0 flex-1">
        <div
          className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-[6px] mb-2"
          style={{ color: 'var(--color-primary)', background: 'var(--color-primary-light)' }}
        >
          <Zap size={11} />
          断点续练
        </div>
        <div className="text-base font-extrabold mb-1" style={{ color: 'var(--color-ink)' }}>
          {`继续上次练习：${subjectName} · 第 ${Math.min(current + 1, total)} 题 / ${total} 题`}
        </div>
        <div className="text-xs" style={{ color: 'var(--color-steel)' }}>
          {`上次练习于 ${timeAgo}中断，点击继续从断点位置开始。`}
        </div>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          onClick={onAbandon}
          className="px-4 py-2.5 rounded-[10px] text-[13px] font-bold transition-colors"
          style={{ background: 'transparent', color: 'var(--color-muted)' }}
        >
          放弃
        </button>
        <button
          onClick={onResume}
          className="inline-flex items-center gap-1.5 px-[18px] py-2.5 rounded-[10px] text-[13px] font-bold whitespace-nowrap transition-colors"
          style={{ background: 'var(--color-primary)', color: '#fff' }}
        >
          继续练习
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
};
