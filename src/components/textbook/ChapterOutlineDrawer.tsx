import { useState, useEffect, useMemo } from 'react';
import { X, ChevronDown, ChevronRight, List, BookText, Cpu, Terminal, Network } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getChaptersByNumber, getChapterTitle } from '@/data/textbook/chapterTree';
import { useTextbookStore } from '@/store/useTextbookStore';

/** 408 四科教材 tab 配置（含像素复古风格图标） */
const SUBJECT_TABS: Array<{ id: string; name: string; icon: LucideIcon }> = [
  { id: 'wangdao-structures', name: '数据结构', icon: BookText },
  { id: 'wangdao-organization', name: '组成原理', icon: Cpu },
  { id: 'wangdao-os', name: '操作系统', icon: Terminal },
  { id: 'wangdao-network', name: '计算机网络', icon: Network },
];

interface Props {
  subject: string;
  activeNodeId: string | null;
  onClose: () => void;
  onSubjectChange: (newSubject: string) => void;
}

/** 按章号排序章节节点 */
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
 * 章节大纲滑出面板（像素复古风格）。
 * 由父组件控制渲染（open 时挂载），内部处理章节树展示、折叠、选中跳转。
 */
export function ChapterOutlineDrawer({ subject, activeNodeId, onClose, onSubjectChange }: Props) {
  const setActiveNodeId = useTextbookStore((s) => s.setActiveNodeId);
  const chaptersByNumber = useMemo(() => getChaptersByNumber(subject), [subject]);

  // 当前激活节点所在主章号
  const activeChapterNum = useMemo(() => {
    if (!activeNodeId) return null;
    for (const [chNum, nodes] of chaptersByNumber) {
      if (nodes.some(n => n.id === activeNodeId)) return chNum;
    }
    return null;
  }, [activeNodeId, chaptersByNumber]);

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
    setActiveNodeId(nodeId);
    onClose();
  };

  return (
    <>
      {/* 点击遮罩关闭（从 top-12 开始，避免覆盖顶部的科目切换器） */}
      <div
        className="absolute left-0 right-0 bottom-0 z-40"
        style={{ top: 52, backgroundColor: 'rgba(0,0,0,0.18)' }}
        onClick={onClose}
      />
      <aside
        className="absolute left-0 bottom-0 z-50 flex flex-col animate-fade-in"
        style={{
          top: 52,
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

        {/* 科目切换栏：4 科像素标签，选中态主色填充 */}
        <div
          className="flex flex-nowrap border-b"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          {SUBJECT_TABS.map((s, idx) => {
            const active = s.id === subject;
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                onClick={() => onSubjectChange(s.id)}
                title={s.name}
                className="flex items-center justify-center gap-1 py-2 flex-1 flex-shrink-0 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                  color: active ? '#fff' : 'var(--color-steel)',
                  borderRight: idx < SUBJECT_TABS.length - 1 ? '1px solid var(--color-hairline)' : 'none',
                }}
              >
                <Icon size={12} className="flex-shrink-0" />
                <span className="text-micro font-medium hidden sm:inline">{s.name}</span>
              </button>
            );
          })}
        </div>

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
                        const isActive = node.id === activeNodeId;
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
