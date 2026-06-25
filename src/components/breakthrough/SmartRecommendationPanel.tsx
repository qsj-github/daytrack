import React from 'react';
import { ChevronRight } from 'lucide-react';
import { getMasteryColor } from '@/utils/masteryColor';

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

export const SmartRecommendationPanel: React.FC<SmartRecommendationPanelProps> = ({
  items,
  onPractice,
  onViewFullGraph,
}) => {
  return (
    <div className="pixel-card p-5">
      <div className="text-base font-bold mb-4" style={{ color: 'var(--color-ink)' }}>智能推荐</div>

      {items.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-sm" style={{ color: 'var(--color-muted)' }}>暂无复习推荐</p>
          <p className="text-xs mt-1" style={{ color: 'var(--color-muted)' }}>完成练习后自动生成</p>
        </div>
      ) : (
        <div className="pixel-list flex flex-col">
          {items.map((item, idx) => {
            const color = getMasteryColor(item.masteryScore);
            const isStarted = item.masteryScore > 0;
            return (
              <div
                key={item.nodeName}
                className="flex items-center justify-between gap-3 py-3 px-1"
                style={{ borderBottom: idx === items.length - 1 ? 'none' : '2px dashed var(--color-hairline-soft)' }}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium mb-1.5" style={{ color: 'var(--color-ink)' }}>{item.nodeName}</div>
                  <div className="flex items-center gap-2">
                    <div className="pixel-progress" style={{ width: 48, height: 6 }}>
                      <div className="pixel-progress-fill" style={{ width: `${item.masteryScore}%`, background: isStarted ? color : 'var(--color-muted)' }} />
                    </div>
                    <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      {isStarted ? `${item.masteryScore}%` : '未开始'}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => onPractice(item.nodeName)}
                  className={isStarted ? 'pixel-btn pixel-btn-primary' : 'pixel-btn'}
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  {isStarted ? `练 ${item.recommendedCount} 题` : '去练习'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <button
        onClick={onViewFullGraph}
        className="pixel-btn pixel-btn-ghost w-full mt-3"
      >
        查看完整知识图谱
        <ChevronRight size={12} />
      </button>
    </div>
  );
};
