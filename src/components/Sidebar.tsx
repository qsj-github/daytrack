import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Plus, GraduationCap, Search,
  Brain, Sparkles, LayoutDashboard,
  BookOpen, Repeat, BarChart3, ListTodo, ClipboardList,
  type LucideIcon,
} from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { usePageStore } from '../store/usePageStore';
import { useCheckinStore } from '../store/useCheckinStore';
import { useAuthStore } from '../store/useAuthStore';
import { NavItem } from './sidebar/NavItem';
import { NavGroup } from './sidebar/NavGroup';
import { RecentDocs } from './sidebar/RecentDocs';
import { SidebarFooter } from './sidebar/SidebarFooter';
import { SearchModal } from './sidebar/SearchModal';
import { StreakWidget } from './sidebar/StreakWidget';

interface NavItemDef {
  path: string;
  icon: LucideIcon;
  label: string;
}

const learningItems: NavItemDef[] = [
  { path: ROUTES.DASHBOARD, icon: LayoutDashboard, label: '我的数据' },
  { path: ROUTES.PRACTICE, icon: Brain, label: '刷题中心' },
  // 模拟考试页此前仅有路由无入口（唯一入口藏在「我的数据」快捷按钮里），补挂到学习分组
  { path: ROUTES.MOCK_EXAM, icon: ClipboardList, label: '模拟考试' },
  { path: ROUTES.FLASHCARD, icon: Repeat, label: '闪卡复习' },
  { path: ROUTES.WRONG_NOTE_SUMMARY, icon: Sparkles, label: '错题复盘' },
  { path: ROUTES.LEARNING_HUB, icon: BookOpen, label: '学习资源' },
];

// 学习辅助工具：数据统计页与任务看板此前仅有路由无入口（孤儿页面），补挂到工具分组
const toolItems: NavItemDef[] = [
  { path: ROUTES.STATS, icon: BarChart3, label: '数据统计' },
  { path: ROUTES.TASKS, icon: ListTodo, label: '任务看板' },
];

export function Sidebar() {
  const { fetchPages, addPage } = usePageStore();
  const checkins = useCheckinStore(s => s.checkins);
  const { currentStreak, maxStreak, loadCheckins, getLastSevenDays, checkin } = useCheckinStore();
  const userId = useAuthStore(s => s.currentUser?.id || 'main');
  const [showSearch, setShowSearch] = useState(false);
  const navigate = useNavigate();
  // 依赖 checkins map（响应式）：手动打卡后立即重算，按钮翻转"已打卡"；
  // 仅依赖 currentStreak 会在"断签后续签"场景（天数不变）下漏更新
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lastSevenDays = useMemo(() => getLastSevenDays(), [checkins, currentStreak, getLastSevenDays]);

  useEffect(() => { fetchPages(); }, [fetchPages]);
  useEffect(() => { loadCheckins(userId); }, [loadCheckins, userId]);

  const handleCheckin = async () => {
    await checkin(userId);
    // 已签到时 checkin 幂等跳过，不重复弹 toast
    if (!useCheckinStore.getState().isCheckedInToday()) return;
    toast.success(`🔥 已连续打卡 ${useCheckinStore.getState().currentStreak} 天！`);
  };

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

  const handleCreatePage = async () => {
    const id = await addPage({
      title: '无标题',
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    navigate(`${ROUTES.DOC}/${id}`);
  };

  return (
    <>
      <nav
        className="w-56 flex flex-col py-0 z-10 flex-shrink-0 overflow-hidden"
        style={{ backgroundColor: 'var(--color-canvas)', borderRight: '2px solid var(--color-hairline)' }}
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
              <NavItem key={path} path={path} icon={icon} label={label} />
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

        {/* Streak widget */}
        <div className="px-3 pb-2 flex-shrink-0">
          <StreakWidget
            currentStreak={currentStreak}
            maxStreak={maxStreak}
            lastSevenDays={lastSevenDays}
            checkedInToday={lastSevenDays[lastSevenDays.length - 1] ?? false}
            onCheckin={handleCheckin}
          />
        </div>

        <SidebarFooter />
      </nav>

      <SearchModal open={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
