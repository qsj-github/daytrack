import { useState, useEffect, useMemo } from 'react';
import { X, ChevronDown, ChevronRight, List } from 'lucide-react';
import { getChaptersByNumber, getChapterTitle, findChapterById } from '@/data/textbook/chapterTree';

interface Props {
  subject: string;
  activeNodeId: string | null;
  onClose: () => void;
  onNodeSelect: (nodeId: string) => void;
}

/** 按 section 字符串排序章节节点（如 1.1 < 1.2 < 10.1） */
function sortBySection(a: { section: string }, b: { section: string }): number {
  const ap = a.section.split('.').map(n => parseInt(n, 10) || 0);
  const bp = b.section.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(ap.length, bp.length); i++) {
    const av = ap[i] || 0;
    const bv = bp[i] || 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

/**
 * 章节大纲侧边栏。
 * 左侧固定宽 288px，内部处理章节树展示、折叠、选中跳转。
 */
export function ChapterOutlineDrawer({ subject, activeNodeId, onClose, onNodeSelect }: Props) {
  const chaptersByNumber = useMemo(() => getChaptersByNumber(subject), [subject]);

  // 当前激活节点所在主章号和section（activeNodeId可能是知识点tag）
  const activeChapterNum = useMemo(() => {
    if (!activeNodeId) return null;
    for (const [chNum, nodes] of chaptersByNumber) {
      if (nodes.some(n => n.id === activeNodeId)) return chNum;
    }
    const node = findChapterById(subject, activeNodeId);
    return node?.chapterNum ?? null;
  }, [activeNodeId, chaptersByNumber, subject]);

  const activeSection = useMemo(() => {
    if (!activeNodeId) return null;
    const node = findChapterById(subject, activeNodeId);
    return node?.section ?? null;
  }, [activeNodeId, subject]);

  // 展开的主章集合：默认展开当前章
  const [expanded, setExpanded] = useState<Set<number>>(
    () => new Set(activeChapterNum != null ? [activeChapterNum] : [1]),
  );

  // 切换科目或当前章变化时，确保当前章处于展开状态
  useEffect(() => {
    if (activeChapterNum != null) {
      setExpanded(prev => prev.has(activeChapterNum) ? prev : new Set(prev).add(activeChapterNum));
    }
  }, [activeChapterNum]);

  const toggle = (chNum: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(chNum)) next.delete(chNum);
      else next.add(chNum);
      return next;
    });
  };

  const handleSelect = (nodeId: string) => {
    onNodeSelect(nodeId);
    onClose();
  };

  return (
    <>
      {/* 遮罩层：点击关闭 */}
      <div
        className="absolute inset-0 z-40"
        style={{ backgroundColor: 'rgba(0,0,0,0.18)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="absolute left-0 top-0 bottom-0 z-50 flex flex-col animate-fade-in"
        style={{
          width: 288,
          backgroundColor: 'var(--color-canvas)',
          borderRight: '2px solid var(--color-hairline)',
          boxShadow: '4px 0 0 0 var(--color-hairline)',
        }}
      >
        <header
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          <div className="flex items-center gap-2">
            <List size={16} style={{ color: 'var(--color-primary)' }} />
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
              章节目录
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭目录"
            className="p-1 rounded-md transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-steel)' }}
          >
            <X size={16} />
          </button>
        </header>

        <nav className="flex-1 overflow-y-auto py-2">
          {Array.from(chaptersByNumber.entries())
            .sort(([a], [b]) => a - b)
            .map(([chNum, nodes]) => {
              const isExpanded = expanded.has(chNum);
              const title = getChapterTitle(subject, chNum);
              const chapterActive = activeChapterNum === chNum;
              return (
                <div key={chNum}>
                  <button
                    onClick={() => toggle(chNum)}
                    className="w-full flex items-center gap-1.5 px-3 py-2 text-left transition-colors hover:bg-[var(--color-surface)]"
                    style={{
                      backgroundColor: chapterActive ? 'var(--color-primary-light)' : 'transparent',
                    }}
                  >
                    {isExpanded
                      ? <ChevronDown size={14} style={{ color: 'var(--color-steel)' }} />
                      : <ChevronRight size={14} style={{ color: 'var(--color-steel)' }} />
                    }
                    <span
                      className="text-caption-bold flex-1 truncate"
                      style={{ color: chapterActive ? 'var(--color-primary)' : 'var(--color-ink)' }}
                    >
                      {title}
                    </span>
                  </button>
                  {isExpanded && (
                    <div className="pb-1">
                      {[...nodes].sort(sortBySection).map(node => {
                        const isActive = node.section === activeSection;
                        return (
                          <button
                            key={node.id}
                            onClick={() => handleSelect(node.id)}
                            className="w-full flex items-center pl-8 pr-3 py-1.5 text-left transition-colors hover:bg-[var(--color-surface)]"
                            style={{
                              backgroundColor: isActive ? 'var(--color-primary-light)' : 'transparent',
                              borderLeft: isActive ? '3px solid var(--color-primary)' : '3px solid transparent',
                            }}
                          >
                            <span
                              className="text-caption flex-1 truncate"
                              style={{
                                color: isActive ? 'var(--color-primary)' : 'var(--color-charcoal)',
                                fontWeight: isActive ? 600 : 400,
                              }}
                            >
                              {node.section} {node.sectionName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </nav>
      </aside>
    </>
  );
}
