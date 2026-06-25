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
    <div className="flex items-end justify-between gap-6 pb-1">
      <div>
        <h1 className="text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--color-ink)', margin: '0 0 4px', letterSpacing: '-0.6px' }}>
          专项突破
        </h1>
        <p className="text-[13px] m-0" style={{ color: 'var(--color-steel)' }}>
          针对薄弱环节精准训练，高效提升应试能力
        </p>
      </div>
      <div className="text-right font-mono text-[13px] leading-[1.5]" style={{ color: 'var(--color-steel)' }}>
        今日已练 <strong style={{ color: 'var(--color-ink)', fontWeight: 700 }}>{todayPracticed}</strong> / 目标 <strong style={{ color: 'var(--color-ink)', fontWeight: 700 }}>{dailyGoal}</strong>
        <br />
        连续打卡 <strong style={{ color: 'var(--color-ink)', fontWeight: 700 }}>{streak}</strong> 天
      </div>
    </div>
  );
};
