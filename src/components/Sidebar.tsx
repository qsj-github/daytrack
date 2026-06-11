import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart2, CheckSquare, Plus, GraduationCap, Search,
  Brain, Sparkles, Network, LayoutDashboard, BookOpen, Target,
  Calendar, Trophy, User,
  type LucideIcon,
} from 'lucide-react';
import { usePageStore } from '../store/usePageStore';
import { useTaskStore } from '../store/useTaskStore';
import { NavItem } from './sidebar/NavItem';
import { NavGroup } from './sidebar/NavGroup';
import { RecentDocs } from './sidebar/RecentDocs';
import { SidebarFooter } from './sidebar/SidebarFooter';
import { SearchModal } from './sidebar/SearchModal';

interface NavItemDef {
  path: string;
  icon: LucideIcon;
  label: string;
}

const learningItems: NavItemDef[] = [
  { path: '/dashboard', icon: LayoutDashboard, label: '仪表盘' },
  { path: '/practice', icon: Brain, label: '题库' },
  { path: '/flashcard', icon: BookOpen, label: '闪卡复习' },
  { path: '/wrong-note-summary', icon: Sparkles, label: '错题本' },
  { path: '/knowledge', icon: Network, label: '知识图谱' },
];

const toolItems: NavItemDef[] = [
  { path: '/tasks', icon: CheckSquare, label: '任务' },
  { path: '/materials', icon: GraduationCap, label: '资料库' },
  { path: '/stats', icon: BarChart2, label: '统计' },
  { path: '/ai-gen', icon: Sparkles, label: 'AI 出题' },
  { path: '/mock-exam', icon: Target, label: '模拟考' },
  { path: '/calendar', icon: Calendar, label: '日历' },
  { path: '/leaderboard', icon: Trophy, label: '排行榜' },
  { path: '/profile', icon: User, label: '个人中心' },
];

export function Sidebar() {
  const { fetchPages, addPage } = usePageStore();
  const { tasks, fetchTasks } = useTaskStore();
  const [showSearch, setShowSearch] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { fetchPages(); }, [fetchPages]);
  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearch(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const todoCount = useMemo(() => {
    return tasks.filter(t => t.status === 'todo').length;
  }, [tasks]);

  const handleCreatePage = async () => {
    const id = await addPage({
      title: '无标题',
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    navigate(`/doc/${id}`);
  };

  return (
    <>
      <nav
        className="w-56 flex flex-col py-0 z-10 flex-shrink-0 overflow-hidden"
        style={{ backgroundColor: 'var(--color-canvas)', borderRight: '1px solid var(--color-hairline)' }}
      >
        {/* Brand */}
        <div
          className="flex items-center gap-2.5 px-4 h-14 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            <GraduationCap size={15} className="text-white" />
          </div>
          <span className="text-body-sm-medium tracking-tight" style={{ color: 'var(--color-ink)' }}>
            DayTrack
          </span>
        </div>

        {/* Search trigger */}
        <div className="px-3 pt-3 pb-2 flex-shrink-0">
          <button
            onClick={() => setShowSearch(true)}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-caption transition-colors hover:opacity-80"
            style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)', border: '1px solid var(--color-hairline)' }}
          >
            <Search size={13} />
            <span>搜索页面...</span>
            <span
              className="ml-auto text-micro px-1.5 py-0.5 rounded"
              style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-stone)' }}
            >
              ⌘K
            </span>
          </button>
        </div>

        {/* Nav groups */}
        <div className="flex-1 overflow-y-auto px-3 py-1 scrollbar-thin">
          <NavGroup label="学习">
            {learningItems.map(({ path, icon, label }) => (
              <NavItem key={path} path={path} icon={icon} label={label} />
            ))}
          </NavGroup>

          <NavGroup label="工具">
            {toolItems.map(({ path, icon, label }) => (
              <NavItem
                key={path}
                path={path}
                icon={icon}
                label={label}
                badge={path === '/tasks' ? todoCount : null}
              />
            ))}
          </NavGroup>

          <RecentDocs />

          {/* Quick create */}
          <div className="pt-2">
            <button
              onClick={handleCreatePage}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer hover:bg-[var(--color-surface)]"
              style={{ color: 'var(--color-charcoal)' }}
            >
              <Plus size={16} className="flex-shrink-0" />
              <span className="text-body-sm">新建页面</span>
            </button>
          </div>
        </div>

        <SidebarFooter />
      </nav>

      <SearchModal open={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
