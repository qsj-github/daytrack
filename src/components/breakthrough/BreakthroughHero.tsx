import React from 'react';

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
    <div className="relative overflow-hidden flex items-center justify-between gap-8 bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-2xl px-7 py-6">
      <div className="absolute -top-8 -right-8 w-28 h-28 rounded-full bg-[var(--card-tint-mint)] opacity-50 pointer-events-none" />
      <div className="absolute -bottom-5 right-16 w-14 h-14 rounded-full bg-[var(--card-tint-lavender)] opacity-40 pointer-events-none" />

      <div className="relative z-10 min-w-0">
        <span className="inline-block px-2.5 py-1 rounded-md text-xs font-extrabold text-[var(--color-primary)] bg-[var(--card-tint-lavender)] mb-2">
          今日推荐
        </span>
        <h2 className="text-xl font-black text-[var(--color-ink)] mb-2">
          {hasRecommendation ? `优先突破：${chapterText}` : `开始 ${subjectName} 练习`}
        </h2>
        <p className="text-body-sm text-[var(--color-steel)]">
          {hasRecommendation
            ? `基于 ${wrongCount} 道错题分析，${chapterText} 正确率低于 50%，建议今日完成针对性练习。`
            : '完成今日目标，持续提升薄弱知识点掌握度。'}
        </p>
      </div>

      <button
        onClick={onStart}
        className="relative z-10 flex-shrink-0 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-pressed)]"
      >
        开始今日突破 →
      </button>
    </div>
  );
};
