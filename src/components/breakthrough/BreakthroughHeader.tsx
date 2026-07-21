import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';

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
  const navigate = useNavigate();

  return (
    <div className="flex items-end justify-between gap-6 mb-3">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate(ROUTES.DASHBOARD)}
          className="p-2 rounded-lg transition-colors hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-steel)' }}
          title="返回我的数据"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-[22px] font-bold mb-1.5" style={{ color: 'var(--color-ink)' }}>
            专项突破
          </h1>
          <p className="text-[13px] m-0" style={{ color: 'var(--color-muted)' }}>
            针对薄弱环节精准训练，高效提升应试能力
          </p>
        </div>
      </div>
      <div className="text-right text-[13px]" style={{ color: 'var(--color-muted)' }}>
        今日已练 <strong style={{ color: 'var(--color-ink)', fontSize: 16 }}>{todayPracticed}</strong> / 目标 {dailyGoal}
        <br />
        连续打卡 <strong style={{ color: 'var(--color-ink)' }}>{streak}</strong> 天
      </div>
    </div>
  );
};
