import React from 'react';
import { ArrowRight } from 'lucide-react';

interface BreakthroughHeroProps {
  subjectName: string;
  recommendedChapters: string[];
  wrongCount: number;
  onStart: () => void;
}

export const BreakthroughHero: React.FC<BreakthroughHeroProps> = ({
  subjectName,
  recommendedChapters,
  wrongCount,
  onStart,
}) => {
  const hasRecommendation = recommendedChapters.length > 0;
  const chapterText = recommendedChapters.slice(0, 2).join('、');

  return (
    <div
      className="relative overflow-hidden rounded-[18px] px-7 py-[26px] flex items-center justify-between gap-8"
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      {/* 装饰圆斑（活力层） */}
      <div
        className="absolute pointer-events-none"
        style={{
          top: '-30px',
          right: '-30px',
          width: '120px',
          height: '120px',
          borderRadius: '50%',
          background: 'var(--accent-mint)',
          opacity: 0.5,
        }}
      />
      <div
        className="absolute pointer-events-none"
        style={{
          bottom: '-20px',
          right: '80px',
          width: '60px',
          height: '60px',
          borderRadius: '50%',
          background: 'var(--accent-lavender)',
          opacity: 0.4,
        }}
      />

      <div className="min-w-0 flex-1 relative z-[1]">
        <div
          className="inline-block text-[11px] font-extrabold tracking-wide px-2.5 py-1 rounded-[6px] mb-2.5"
          style={{
            color: 'var(--color-primary)',
            background: 'var(--color-primary-light)',
            letterSpacing: '0.5px',
          }}
        >
          {hasRecommendation ? '薄弱预警' : '今日推荐'}
        </div>
        <h2 className="text-xl font-extrabold mb-2" style={{ color: 'var(--color-ink)' }}>
          {hasRecommendation ? `优先突破：${chapterText}` : `开始 ${subjectName} 练习`}
        </h2>
        <p className="text-sm m-0" style={{ color: 'var(--color-steel)', maxWidth: 520 }}>
          {hasRecommendation
            ? `基于 ${wrongCount} 道错题分析，${chapterText} 正确率低于 50%，建议今日完成针对性练习。`
            : '完成今日目标，持续提升薄弱知识点掌握度。'}
        </p>
      </div>

      <button
        onClick={onStart}
        className="relative z-[1] inline-flex items-center gap-2 px-[22px] py-3 rounded-[10px] text-sm font-bold whitespace-nowrap transition-transform hover:scale-[1.02] active:scale-[0.98]"
        style={{ background: 'var(--color-primary)', color: '#fff' }}
      >
        开始今日突破
        <ArrowRight size={16} />
      </button>
    </div>
  );
};
