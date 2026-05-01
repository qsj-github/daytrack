import { useState } from 'react';
import { ChevronRight, FileText, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { KnowledgeChapter, KnowledgeSectionNode, KnowledgePoint } from '../../types';

function PointItem({
  point,
  isSelected,
  onClick,
}: {
  point: KnowledgePoint;
  isSelected: boolean;
  onClick: () => void;
}) {
  const icon = {
    core: { color: 'text-amber-500' },
    important: { color: 'text-blue-500' },
    supplementary: { color: 'text-gray-400' },
  }[point.importance];

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs rounded-lg transition-all ${
        isSelected
          ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 font-bold'
          : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50'
      }`}
    >
      <FileText size={10} className={isSelected ? 'text-primary-500' : icon.color} />
      <span className="truncate">{point.title}</span>
    </button>
  );
}

function SectionNode({
  section,
  selectedPointId,
  onSelectPoint,
}: {
  section: KnowledgeSectionNode;
  selectedPointId: string | null;
  onSelectPoint: (point: KnowledgePoint) => void;
}) {
  const isAnySelected = section.points.some((p) => p.id === selectedPointId);

  return (
    <div className="ml-3">
      <p className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
        isAnySelected ? 'text-primary-500' : 'text-gray-400 dark:text-gray-500'
      }`}>
        {section.title}
      </p>
      <div className="space-y-0.5 mt-0.5">
        {section.points.map((point) => (
          <PointItem
            key={point.id}
            point={point}
            isSelected={selectedPointId === point.id}
            onClick={() => onSelectPoint(point)}
          />
        ))}
      </div>
    </div>
  );
}

function ChapterTree({
  chapters,
  selectedPointId,
  onSelectPoint,
}: {
  chapters: KnowledgeChapter[];
  selectedPointId: string | null;
  onSelectPoint: (point: KnowledgePoint, chapterTitle: string, sectionTitle: string) => void;
}) {
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(() => {
    if (chapters.length > 0) return new Set([chapters[0].id]);
    return new Set();
  });

  const toggleChapter = (id: string) => {
    setExpandedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-1">
      {chapters.map((ch) => {
        const isExpanded = expandedChapters.has(ch.id);
        return (
          <div key={ch.id}>
            <button
              onClick={() => toggleChapter(ch.id)}
              className={`w-full flex items-center gap-2 px-3 py-2.5 text-left text-xs font-bold rounded-xl transition-all ${
                isExpanded
                  ? 'bg-primary-50/50 dark:bg-primary-900/10 text-primary-700 dark:text-primary-300'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50'
              }`}
            >
              <ChevronRight
                size={12}
                className={`transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
              />
              <span className="truncate">{ch.title}</span>
            </button>
            {isExpanded && (
              <div className="py-1 space-y-2">
                {ch.sections.map((section) => (
                  <SectionNode
                    key={section.id}
                    section={section}
                    selectedPointId={selectedPointId}
                    onSelectPoint={(point) => onSelectPoint(point, ch.title, section.title)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface KnowledgeSidebarProps {
  chapters: KnowledgeChapter[];
  selectedPointId: string | null;
  onSelectPoint: (point: KnowledgePoint, chapterTitle: string, sectionTitle: string) => void;
}

export function KnowledgeSidebar({ chapters, selectedPointId, onSelectPoint }: KnowledgeSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <div className="w-10 flex-shrink-0 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm flex flex-col items-center py-3 gap-3">
        <button
          onClick={() => setCollapsed(false)}
          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all"
          title="展开目录"
        >
          <PanelLeftOpen size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="w-72 flex-shrink-0 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-gray-50 dark:border-gray-800">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-[0.2em]">目录</p>
        <button
          onClick={() => setCollapsed(true)}
          className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all"
          title="收起目录"
        >
          <PanelLeftClose size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {chapters.length > 0 ? (
          <ChapterTree chapters={chapters} selectedPointId={selectedPointId} onSelectPoint={onSelectPoint} />
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-gray-400">
            <p className="text-xs font-bold">加载中...</p>
          </div>
        )}
      </div>
    </div>
  );
}
