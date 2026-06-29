import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { CHAPTERS_BY_NUMBER, getChapterTitle } from '@/data/textbook/chapterTree';
import { cn } from '@/utils/cn';
import type { ChapterProgress } from '@/types';

interface Props {
  activeNodeId: string | null;
  onSelectNode: (id: string) => void;
  progress: ChapterProgress[];
}

/** 阅读状态徽标：未读（灰点）/ 在读（蓝点）/ 已读（绿勾） */
function StatusBadge({ status }: { status?: ChapterProgress['status'] }) {
  if (status === 'completed') {
    return (
      <span
        className="w-2 h-2 rounded-full inline-block flex-shrink-0"
        style={{ backgroundColor: 'var(--color-success)' }}
      />
    );
  }
  if (status === 'reading') {
    return (
      <span
        className="w-2 h-2 rounded-full inline-block flex-shrink-0"
        style={{ backgroundColor: 'var(--color-primary)' }}
      />
    );
  }
  return (
    <span
      className="w-2 h-2 rounded-full inline-block flex-shrink-0"
      style={{ backgroundColor: 'var(--color-hairline-soft)' }}
    />
  );
}

export function TextbookChapterTree({ activeNodeId, onSelectNode, progress }: Props) {
  const progressMap = new Map(progress.map((p) => [p.nodeId, p]));
  // 默认展开第 1 章
  const [expandedChapters, setExpandedChapters] = useState<Set<number>>(new Set([1]));

  const toggleChapter = (num: number) => {
    setExpandedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  return (
    <aside
      className="w-60 shrink-0 border-r overflow-y-auto p-3"
      style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
    >
      <div
        className="text-micro-upper mb-3 px-2"
        style={{ color: 'var(--color-stone)' }}
      >
        数据结构 · 王道教材
      </div>
      {Array.from(CHAPTERS_BY_NUMBER.entries()).map(([chapterNum, nodes]) => {
        const expanded = expandedChapters.has(chapterNum);
        // 该章的完成节点数
        const completedCount = nodes.filter((n) => progressMap.get(n.id)?.status === 'completed').length;
        return (
          <div key={chapterNum} className="mb-1">
            {/* 章标题（可折叠） */}
            <button
              onClick={() => toggleChapter(chapterNum)}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md transition-colors hover:bg-[var(--color-surface)]"
              style={{ color: 'var(--color-ink)' }}
            >
              <ChevronRight
                size={12}
                className="flex-shrink-0 transition-transform duration-150"
                style={{ transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
              />
              <span className="text-body-sm-medium flex-1 text-left">
                {getChapterTitle(chapterNum)}
              </span>
              {completedCount > 0 && (
                <span
                  className="text-micro px-1.5 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--card-tint-mint)',
                    color: 'var(--color-success)',
                  }}
                >
                  {completedCount}/{nodes.length}
                </span>
              )}
            </button>
            {/* 子节列表（展开时显示） */}
            {expanded && (
              <div className="space-y-0.5 ml-3 mt-0.5">
                {nodes.map((node) => {
                  const isActive = activeNodeId === node.id;
                  const status = progressMap.get(node.id)?.status;
                  return (
                    <button
                      key={node.id}
                      onClick={() => onSelectNode(node.id)}
                      className={cn(
                        'w-full flex items-center gap-2 pl-2 pr-2 py-1.5 rounded-md text-body-sm transition-colors',
                      )}
                      style={{
                        backgroundColor: isActive
                          ? 'var(--card-tint-lavender)'
                          : 'transparent',
                        color: isActive
                          ? 'var(--color-primary)'
                          : 'var(--color-charcoal)',
                      }}
                    >
                      <StatusBadge status={status} />
                      <span className="flex-1 text-left truncate">{node.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}
