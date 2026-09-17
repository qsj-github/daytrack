import { useMemo, useState, useEffect } from 'react';
import { X, Check } from 'lucide-react';
import { getChaptersByNumber, getChapterTitle } from '@/data/textbook/chapterTree';
import { useTextbookStore } from '@/store/useTextbookStore';
import type { ChapterNode } from '@/types';

interface Props {
  subject: string;
  currentNodeId: string | null;
  onSelect: (nodeId: string) => void;
  onClose: () => void;
}

/**
 * 教材章节目录抽屉：章 → 节 两级导航。
 * 数据来自 chapterTree 的 getChaptersByNumber（按 section 去重后的小节），
 * 点击节点经 URL nodeId 触发 PDF 跳页。
 */
export function ChapterCatalogDrawer({ subject, currentNodeId, onSelect, onClose }: Props) {
  const progress = useTextbookStore((s) => s.progress);

  const chapterGroups = useMemo(() => {
    const byNumber = getChaptersByNumber(subject);
    return [...byNumber.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([num, sections]) => ({
        num,
        title: getChapterTitle(subject, num),
        sections,
      }));
  }, [subject]);

  const currentNode = useMemo(
    () => chapterGroups.flatMap(g => g.sections).find(s => s.id === currentNodeId) ?? null,
    [chapterGroups, currentNodeId],
  );

  // 默认仅展开当前章
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    if (currentNode) initial.add(currentNode.chapterNum);
    return initial;
  });

  // 从外部跳转（URL 变化）时自动展开目标章
  useEffect(() => {
    if (currentNode) {
      setExpanded(prev => new Set(prev).add(currentNode.chapterNum));
    }
  }, [currentNode?.chapterNum]); // eslint-disable-line react-hooks/exhaustive-deps

  const completedIds = useMemo(
    () => new Set(progress.filter(p => p.status === 'completed').map(p => p.nodeId)),
    [progress],
  );

  const toggleChapter = (num: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  const renderSection = (node: ChapterNode, isLast: boolean) => {
    const active = node.id === currentNodeId;
    const completed = completedIds.has(node.id);
    return (
      <button
        key={node.id}
        onClick={() => onSelect(node.id)}
        className="w-full flex items-center gap-2 text-left transition-colors hover:bg-[var(--color-surface)]"
        style={{
          padding: '7px 12px 7px 24px',
          borderBottom: isLast ? 'none' : '1px solid var(--color-hairline-soft)',
          background: active ? 'var(--color-primary-soft, var(--color-surface))' : 'transparent',
          color: active ? 'var(--color-primary)' : 'var(--color-charcoal)',
          fontWeight: active ? 600 : 400,
        }}
      >
        <span className="text-micro shrink-0 tabular-nums" style={{ color: active ? 'var(--color-primary)' : 'var(--color-stone)' }}>
          {node.section}
        </span>
        <span className="text-caption truncate flex-1">{node.sectionName || node.label}</span>
        {completed && (
          <Check size={13} className="shrink-0" style={{ color: 'var(--color-success)' }} aria-label="已完成" />
        )}
      </button>
    );
  };

  return (
    <>
      {/* 点击遮罩关闭 */}
      <div
        className="absolute inset-0 z-30"
        style={{ background: 'rgba(0,0,0,0.25)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="absolute left-0 top-0 bottom-0 z-40 flex flex-col animate-slide-in-left"
        style={{
          width: 300,
          maxWidth: '85%',
          background: 'var(--color-canvas)',
          borderRight: '1px solid var(--color-hairline)',
          boxShadow: 'var(--shadow-lg, 0 4px 24px rgba(0,0,0,0.12))',
        }}
        aria-label="教材章节目录"
      >
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <span className="text-caption-bold" style={{ color: 'var(--color-ink)' }}>目录</span>
          <button
            onClick={onClose}
            className="p-1 rounded-md transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-steel)' }}
            aria-label="关闭目录"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {chapterGroups.map(group => {
            const isOpen = expanded.has(group.num);
            const groupActive = currentNode?.chapterNum === group.num;
            return (
              <div key={group.num}>
                <button
                  onClick={() => toggleChapter(group.num)}
                  className="w-full flex items-center justify-between text-left transition-colors hover:bg-[var(--color-surface)]"
                  style={{
                    padding: '9px 12px',
                    borderBottom: '1px solid var(--color-hairline-soft)',
                    background: groupActive ? 'var(--color-surface)' : 'transparent',
                  }}
                >
                  <span
                    className="text-caption-bold truncate"
                    style={{ color: groupActive ? 'var(--color-primary)' : 'var(--color-ink)' }}
                  >
                    {group.title}
                  </span>
                  <span
                    className="text-micro shrink-0 ml-2 transition-transform"
                    style={{
                      color: 'var(--color-stone)',
                      transform: isOpen ? 'rotate(90deg)' : 'none',
                    }}
                  >
                    ▶
                  </span>
                </button>
                {isOpen && group.sections.map((node, i) => renderSection(node, i === group.sections.length - 1))}
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
