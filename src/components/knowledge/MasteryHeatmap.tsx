import { useMemo } from 'react';
import { Play } from 'lucide-react';
import type { KnowledgeNode, KnowledgeProgress } from '@/types';
import { cn } from '@/utils/cn';

interface MasteryHeatmapProps {
  tree: KnowledgeNode[];
  progress: KnowledgeProgress[];
  onSelectNode: (nodeId: string) => void;
  onPractice?: (nodeId: string) => void;
  examFrequencyMap?: Map<string, number>;
  className?: string;
}

function getMasteryColor(mastery: number): string {
  if (mastery === 0) return 'bg-gray-100 dark:bg-gray-800 text-gray-400';
  if (mastery < 30) return 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400';
  if (mastery < 60) return 'bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400';
  if (mastery < 80) return 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400';
  return 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400';
}

function getMasteryBg(mastery: number): string {
  if (mastery === 0) return 'var(--color-hairline)';
  if (mastery < 30) return '#fecaca';
  if (mastery < 60) return '#fed7aa';
  if (mastery < 80) return '#bfdbfe';
  return '#bbf7d0';
}

export function MasteryHeatmap({ tree, progress, onSelectNode, onPractice, examFrequencyMap, className }: MasteryHeatmapProps) {
  const progressMap = useMemo(() => {
    const m = new Map<string, KnowledgeProgress>();
    progress.forEach((p) => m.set(p.nodeId, p));
    return m;
  }, [progress]);

  // Group nodes by chapter (level 1 parents)
  const chapters = useMemo(() => {
    const chaps: { id: string; label: string; children: KnowledgeNode[] }[] = [];
    const chMap = new Map<string, { id: string; label: string; children: KnowledgeNode[] }>();

    tree.forEach((node) => {
      if (node.level === 0) return; // skip root
      if (node.level === 1) {
        const ch = { id: node.id, label: node.label, children: [] };
        chaps.push(ch);
        chMap.set(node.id, ch);
      } else if (node.parentId) {
        // Find the top-level chapter ancestor
        const parentId = node.parentId;
        const parentNode = tree.find((n) => n.id === parentId);
        if (parentNode && parentNode.level === 1) {
          const ch = chMap.get(parentId);
          if (ch) ch.children.push(node);
        } else if (parentNode && parentNode.parentId) {
          // level 2+ node, find level 1 ancestor
          const grandparent = tree.find((n) => n.id === parentNode.parentId);
          if (grandparent && grandparent.level === 1) {
            const ch = chMap.get(grandparent.id);
            if (ch) ch.children.push(node);
          }
        }
      }
    });

    return chaps.filter((ch) => ch.children.length > 0);
  }, [tree]);

  const totalNodes = tree.filter((n) => n.level > 0).length;
  const practicedNodes = progress.filter((p) => p.practiceCount > 0).length;

  return (
    <div className={cn('p-4 space-y-4 overflow-y-auto', className)}>
      {/* legend */}
      <div className="flex items-center gap-3 text-xs text-gray-500 mb-2">
        <span>掌握度：</span>
        {[
          { label: '未练习', bg: 'var(--color-hairline)' },
          { label: '薄弱', bg: '#fecaca' },
          { label: '发展中', bg: '#fed7aa' },
          { label: '良好', bg: '#bfdbfe' },
          { label: '精通', bg: '#bbf7d0' },
        ].map((item) => (
          <span key={item.label} className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: item.bg }} />
            {item.label}
          </span>
        ))}
      </div>

      {/* summary */}
      <div className="text-xs text-gray-400">
        共 {totalNodes} 个知识点，已练习 {practicedNodes} 个
      </div>

      {/* heatmap grid per chapter */}
      <div className="space-y-4">
        {chapters.map((ch) => {
          const chProgress = progressMap.get(ch.id);
          const chMastery = chProgress?.mastery ?? 0;

          return (
            <div key={ch.id} className="rounded-xl border border-gray-100 dark:border-gray-800 p-4">
              {/* chapter header */}
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => onSelectNode(ch.id)}
                  className="text-sm font-bold text-gray-800 dark:text-gray-200 hover:text-primary-600 transition-colors"
                >
                  {ch.label}
                </button>
                <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full', getMasteryColor(chMastery))}>
                  {chMastery}%
                </span>
              </div>

              {/* chapter-level progress bar */}
              <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 mb-3">
                <div
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: `${chMastery}%`,
                    backgroundColor: chMastery >= 80 ? '#22c55e' : chMastery >= 60 ? '#3b82f6' : chMastery >= 30 ? '#f97316' : '#ef4444',
                  }}
                />
              </div>

              {/* children heatmap tiles */}
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                {ch.children.map((child) => {
                  const cp = progressMap.get(child.id);
                  const m = cp?.mastery ?? 0;
                  const freq = examFrequencyMap?.get(child.id) ?? 0;
                  return (
                    <div
                      key={child.id}
                      title={`${child.label}: ${m}%${freq > 0 ? ` (考频: ${freq})` : ''}`}
                      className="group relative rounded-md transition-all hover:scale-105 hover:shadow-md"
                      style={{ backgroundColor: getMasteryBg(m), minHeight: 48 }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectNode(child.id)}
                        className="w-full h-full flex flex-col items-center justify-center p-1.5"
                      >
                        {freq >= 3 && (
                          <span className="absolute top-0.5 right-0.5 px-1 py-0.5 rounded-full bg-amber-500 text-white text-[8px] font-bold leading-none">
                            {freq > 9 ? '9+' : freq}
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-gray-700 dark:text-gray-300 leading-tight text-center line-clamp-2">
                          {child.label.length > 6 ? child.label.slice(0, 6) + '…' : child.label}
                        </span>
                        <span className="text-[9px] text-gray-500 mt-0.5">{m}%</span>
                      </button>
                      {m > 0 && m < 40 && onPractice && (
                        <button
                          type="button"
                          onClick={() => onPractice(child.id)}
                          className="absolute bottom-0.5 right-0.5 p-0.5 rounded-sm bg-white/80 dark:bg-gray-800/80 text-primary-500 hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors"
                          title="针对此知识点练习"
                        >
                          <Play size={10} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
