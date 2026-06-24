import React from 'react';

interface BreakthroughHeaderProps {
  todayPracticed: number;
  dailyGoal: number;
  streak: number;
}

export const BreakthroughHeader: React.FC<BreakthroughHeaderProps> = ({
  todayPracticed,
  dailyGoal,
  streak,
}) => {
  return (
    <div className="flex items-end justify-between pb-1">
      <div>
        <h1 className="text-display-sm font-black tracking-tight text-[var(--color-ink)]">
          专项突破
        </h1>
        <p className="text-body-sm text-[var(--color-steel)] mt-1">
          针对薄弱环节精准训练，高效提升应试能力
        </p>
      </div>
      <div className="text-right font-mono text-body-sm text-[var(--color-steel)] leading-relaxed">
        <div>
          今日已练 <strong className="text-[var(--color-ink)]">{todayPracticed}</strong> / 目标{' '}
          <strong className="text-[var(--color-ink)]">{dailyGoal}</strong>
        </div>
        <div>
          连续打卡 <strong className="text-[var(--color-ink)]">{streak}</strong> 天
        </div>
      </div>
    </div>
  );
};
