import { RotateCcw } from 'lucide-react';
import { useState } from 'react';

interface ProgressRingCardProps {
  progress: number;
  completedCount: number;
  totalChapters: number;
  currentRound: string;
  onStartRound2: () => void;
  onResetProgress?: () => void;
  subject: string;
  chapters: string[];
  completedChapters: string[];
}

const SUBJECT_COLORS: Record<string, string> = {
  '数据结构': 'var(--color-link-blue)',
  '计算机组成原理': 'var(--color-success)',
  '操作系统': 'var(--color-primary)',
  '计算机网络': 'var(--color-error)',
};

export function ProgressRingCard({
  progress,
  completedCount,
  totalChapters,
  currentRound,
  onStartRound2,
  onResetProgress,
  subject,
  chapters,
  completedChapters,
}: ProgressRingCardProps) {
  const [showConfirm, setShowConfirm] = useState(false);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progress / 100) * circumference;
  const color = SUBJECT_COLORS[subject] || 'var(--color-primary)';

  return (
    <div className="card-base !p-5 h-full flex flex-col items-center justify-center gap-4">
      {/* SVG 环形进度 */}
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r={radius} fill="none"
            stroke="var(--color-hairline-soft)" strokeWidth="10" />
          <circle cx="60" cy="60" r={radius} fill="none"
            stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-h2 tabular-nums" style={{ color: 'var(--color-ink)' }}>{progress}%</span>
          <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{currentRound === 'round1' ? '一轮' : '二轮'}</span>
        </div>
      </div>

      {/* 科目信息 */}
      <div className="text-center">
        <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>{subject}</p>
        <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
          已完成 {completedCount} / {totalChapters} 章
        </p>
      </div>

      {/* 进度条 */}
      <div className="w-full h-1.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
        <div className="h-full rounded-full transition-all duration-500"
          style={{ width: `${progress}%`, backgroundColor: color }}
        />
      </div>

      {/* 章节列表 */}
      <div className="w-full space-y-1">
        {chapters.slice(0, 5).map((ch) => {
          const done = completedChapters.includes(ch);
          return (
            <div key={ch} className="flex items-center gap-2 text-caption">
              <span className="w-4 h-4 rounded-full flex items-center justify-center text-[10px]"
                style={{
                  backgroundColor: done ? 'var(--card-tint-mint)' : 'var(--color-hairline-soft)',
                  color: done ? 'var(--color-success)' : 'var(--color-steel)',
                }}
              >
                {done ? '✓' : ''}
              </span>
              <span className="truncate" style={{ color: done ? 'var(--color-ink)' : 'var(--color-steel)' }}>
                {ch}
              </span>
            </div>
          );
        })}
        {chapters.length > 5 && (
          <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
            +{chapters.length - 5} 更多章节
          </p>
        )}
      </div>

      {/* 二轮按钮 */}
      {currentRound === 'round1' && progress === 100 && (
        <button onClick={onStartRound2} className="btn-primary w-full !justify-center text-caption">
          开启二轮突破
        </button>
      )}

      {/* 重置进度 */}
      {completedCount > 0 && onResetProgress && (
        <div className="w-full">
          {showConfirm ? (
            <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: 'var(--card-tint-rose)' }}>
              <span className="text-caption flex-1" style={{ color: 'var(--color-error)' }}>确认重置 {completedCount} 章进度？</span>
              <button
                onClick={() => { onResetProgress(); setShowConfirm(false); }}
                className="px-2 py-1 rounded text-caption-bold"
                style={{ backgroundColor: 'var(--color-error)', color: 'var(--color-on-dark)' }}
              >
                确认
              </button>
              <button
                onClick={() => setShowConfirm(false)}
                className="px-2 py-1 rounded text-caption"
                style={{ color: 'var(--color-steel)' }}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowConfirm(true)}
              className="flex items-center justify-center gap-2 w-full py-2 rounded-lg text-caption transition-colors"
              style={{
                backgroundColor: 'var(--card-tint-rose)',
                color: 'var(--color-error)',
                border: '1px solid var(--color-error)',
              }}
            >
              <RotateCcw size={14} />
              重置章节进度
            </button>
          )}
        </div>
      )}
    </div>
  );
}
