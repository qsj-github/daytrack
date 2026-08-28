import { useState } from 'react';
import { FileText, Plus, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePageStore } from '@/store/usePageStore';

interface RecentDocsProps {
  onCreated?: () => void;
}

export function RecentDocs({ onCreated }: RecentDocsProps) {
  const { pages, addPage } = usePageStore();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(true);
  const recentPages = pages.slice(0, 3);

  const handleCreate = async () => {
    try {
      const id = await addPage({
        title: '无标题',
        type: 'doc',
        parentId: null,
        taskId: null,
        date: null,
        tags: [],
      });
      navigate(`/doc/${id}`);
      onCreated?.();
    } catch {
      // 新建文档失败时静默处理，避免未处理的中断
    }
  };

  return (
    <div className="pt-3 pb-1">
      <div
        className="flex items-center justify-between px-3 cursor-pointer hover:opacity-80 select-none"
        onClick={() => setCollapsed(c => !c)}
      >
        <span className="text-micro flex items-center gap-1" style={{ color: 'var(--color-stone)' }}>
          <ChevronRight
            size={10}
            className="transition-transform duration-150 flex-shrink-0"
            style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(90deg)' }}
          />
          最近文档
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); handleCreate(); }}
          className="p-0.5 rounded-sm hover:bg-[var(--color-surface)] transition-colors"
          style={{ color: 'var(--color-stone)' }}
        >
          <Plus size={12} />
        </button>
      </div>
      {!collapsed && recentPages.map(page => (
        <div
          key={page.id}
          onClick={() => navigate(`/doc/${page.id}`)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-md cursor-pointer hover:bg-[var(--color-surface)] transition-colors"
          style={{ color: 'var(--color-charcoal)' }}
        >
          <FileText size={12} style={{ color: 'var(--color-stone)' }} className="flex-shrink-0" />
          <span className="text-body-sm truncate flex-1">{page.title}</span>
        </div>
      ))}
    </div>
  );
}
