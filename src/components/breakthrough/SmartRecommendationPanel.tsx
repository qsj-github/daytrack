import React from 'react';

export interface RecommendationItem {
  nodeName: string;
  masteryScore: number;
  recommendedCount: number;
}

interface SmartRecommendationPanelProps {
  items: RecommendationItem[];
  onPractice: (nodeName: string) => void;
  onViewFullGraph: () => void;
}

function getMasteryColor(score: number): string {
  if (score === 0) return 'var(--color-muted)';
  if (score < 50) return 'var(--color-warning)';
  return 'var(--color-success)';
}

function getMasteryLabel(score: number): string {
  if (score === 0) return '未开始';
  return `${score}%`;
}

export const SmartRecommendationPanel: React.FC<SmartRecommendationPanelProps> = ({
  items,
  onPractice,
  onViewFullGraph,
}) => {
  return (
    <div className="relative overflow-hidden bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-2xl p-5">
      <div className="absolute -top-4 -right-4 w-10 h-10 rounded-full bg-[var(--card-tint-cream)] opacity-35 pointer-events-none" />
      <div className="absolute -bottom-3 -left-3 w-7 h-7 rounded-full bg-[var(--card-tint-rose)] opacity-35 pointer-events-none" />

      <h3 className="text-sm font-black text-[var(--color-ink)] mb-4">智能推荐</h3>

      {items.length === 0 ? (
        <p className="text-xs text-[var(--color-steel)]">暂无复习推荐，完成练习后生成。</p>
      ) : (
        <div className="flex flex-col">
          {items.map((item) => {
            const color = getMasteryColor(item.masteryScore);
            return (
              <div key={item.nodeName} className="flex items-center justify-between py-3 border-b border-[var(--color-hairline)] last:border-0">
                <div className="min-w-0 pr-3">
                  <div className="text-sm font-black text-[var(--color-ink)] mb-1 truncate">{item.nodeName}</div>
                  <div className="flex items-center gap-2">
                    <div className="w-14 h-1 bg-[var(--color-surface)] rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${item.masteryScore}%`, backgroundColor: color }} />
                    </div>
                    <span className="text-xs font-semibold font-mono text-[var(--color-steel)]">{getMasteryLabel(item.masteryScore)}</span>
                  </div>
                </div>
                <button
                  onClick={() => onPractice(item.nodeName)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    item.masteryScore > 0
                      ? 'bg-[var(--card-tint-lavender)] text-[var(--color-primary)]'
                      : 'border border-[var(--color-hairline)] text-[var(--color-steel)]'
                  }`}
                >
                  {item.masteryScore > 0 ? `练 ${item.recommendedCount} 题` : '去练习'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <button
        onClick={onViewFullGraph}
        className="w-full mt-3 text-center text-xs font-bold text-[var(--color-primary)]"
      >
        查看完整知识图谱 →
      </button>
    </div>
  );
};
