import { useMemo } from 'react';

interface KnowledgeMapProps {
  subject: string;
  chapters: string[];
  completedChapters: string[];
  chapterQuestionsCount: (ch: string) => number;
  onStartChapter: (ch: string) => void;
}

type NodeStatus = 'completed' | 'available';

function getStatus(ch: string, completedChapters: string[]): NodeStatus {
  if (completedChapters.includes(ch)) return 'completed';
  return 'available';
}

const STATUS_STYLES: Record<NodeStatus, { bg: string; color: string; icon: string }> = {
  'completed': { bg: 'var(--card-tint-mint)', color: 'var(--color-success)', icon: '✓' },
  'available': { bg: 'var(--card-tint-lavender)', color: 'var(--color-primary)', icon: '▶' },
};

export function KnowledgeMap({ subject, chapters, completedChapters, chapterQuestionsCount, onStartChapter }: KnowledgeMapProps) {
  const nodes = useMemo(() => chapters.map((ch) => ({
    chapter: ch,
    status: getStatus(ch, completedChapters),
    count: chapterQuestionsCount(ch),
  })), [chapters, completedChapters, chapterQuestionsCount]);

  if (nodes.length === 0) return null;

  const COLS = 6;
  const rows = Math.ceil(nodes.length / COLS);

  return (
    <div className="card-base !p-5">
      <p className="text-body-sm-medium mb-4" style={{ color: 'var(--color-ink)' }}>
        章节知识地图 · {subject}
      </p>

      <div className="space-y-1.5">
        {Array.from({ length: rows }, (_, rowIdx) => {
          const start = rowIdx * COLS;
          const row = nodes.slice(start, start + COLS);
          return (
            <div key={rowIdx}>
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
                {row.map((node, nodeIdx) => {
                  const style = STATUS_STYLES[node.status];
                  return (
                    <div key={node.chapter} className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => onStartChapter(node.chapter)}
                        className="relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg transition-all w-full"
                        style={{ backgroundColor: style.bg, cursor: 'pointer' }}
                      >
                        <span className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold"
                          style={{ backgroundColor: style.color, color: 'var(--color-on-dark)' }}
                        >
                          {style.icon}
                        </span>
                        <span className="text-micro font-medium truncate max-w-[56px]" style={{ color: style.color }}>
                          {node.chapter}
                        </span>
                        <span className="text-[9px]" style={{ color: 'var(--color-steel)' }}>
                          {node.count}题
                        </span>
                      </button>

                      {/* 连接箭头 */}
                      {nodeIdx < row.length - 1 && (
                        <span className="text-[8px]" style={{ color: 'var(--color-hairline)' }}>→</span>
                      )}
                    </div>
                  );
                })}
                {/* 空位填充（末行不满时保持网格对齐） */}
                {Array.from({ length: COLS - row.length }, (_, i) => (
                  <div key={`empty-${i}`} />
                ))}
              </div>

              {/* 行间向下箭头（非最后一行） */}
              {rowIdx < rows - 1 && (
                <div className="flex justify-end pr-4 mt-1">
                  <span className="text-[10px]" style={{ color: 'var(--color-hairline)' }}>↓</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 图例 */}
      <div className="flex items-center gap-4 mt-4 pt-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
        <span className="flex items-center gap-1.5 text-micro" style={{ color: 'var(--color-steel)' }}>
          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: 'var(--card-tint-mint)' }} /> 已完成
        </span>
        <span className="flex items-center gap-1.5 text-micro" style={{ color: 'var(--color-steel)' }}>
          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: 'var(--card-tint-lavender)' }} /> 可练习
        </span>
      </div>
    </div>
  );
}
