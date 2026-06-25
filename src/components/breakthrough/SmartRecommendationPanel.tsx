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
    <div
      className="relative overflow-hidden rounded-[18px] p-[22px]"
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      {/* 装饰圆角（活力层） */}
      <div
        className="absolute pointer-events-none"
        style={{ top: '-16px', right: '-16px', width: '40px', height: '40px', borderRadius: '50%', background: 'var(--accent-cream)', opacity: 0.35 }}
      />
      <div
        className="absolute pointer-events-none"
        style={{ bottom: '-12px', left: '-12px', width: '28px', height: '28px', borderRadius: '50%', background: 'var(--accent-rose)', opacity: 0.35 }}
      />

      <div className="text-sm font-extrabold mb-4 relative" style={{ color: 'var(--color-ink)' }}>智能推荐</div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 relative">
          <p className="text-xs" style={{ color: 'var(--color-steel)' }}>暂无复习推荐</p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-muted)' }}>完成练习后自动生成</p>
        </div>
      ) : (
        <div className="flex flex-col relative">
          {items.map((item, idx) => {
            const color = getMasteryColor(item.masteryScore);
            const isStarted = item.masteryScore > 0;
            return (
              <div
                key={item.nodeName}
                className="flex items-center justify-between py-3"
                style={{ borderBottom: idx === items.length - 1 ? 'none' : '1px solid var(--color-hairline)' }}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-bold mb-[5px]" style={{ color: 'var(--color-ink)' }}>{item.nodeName}</div>
                  <div className="flex items-center gap-2">
                    <div className="w-14 h-1 rounded-[2px] overflow-hidden" style={{ background: '#edf2f7' }}>
                      <div className="h-full rounded-[2px]" style={{ width: `${item.masteryScore}%`, background: isStarted ? color : 'var(--color-muted)' }} />
                    </div>
                    <span className="text-[11px] font-semibold font-mono" style={{ color: 'var(--color-steel)' }}>
                      {isStarted ? `${item.masteryScore}%` : '未开始'}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => onPractice(item.nodeName)}
                  className="px-2.5 py-[5px] rounded-[7px] text-[11px] font-bold whitespace-nowrap transition-colors"
                  style={
                    isStarted
                      ? { background: 'var(--color-primary-light)', color: 'var(--color-primary)', border: '1px solid var(--color-primary-light)' }
                      : { background: 'var(--color-canvas)', color: 'var(--color-steel)', border: '1px solid var(--color-hairline)' }
                  }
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
        className="w-full text-center text-xs font-bold mt-3 transition-colors"
        style={{ color: 'var(--color-primary)' }}
      >
        查看完整知识图谱
        <ChevronRight size={12} className="inline ml-0.5" />
      </button>
    </div>
  );
};
