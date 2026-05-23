import { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { BarChart2, CheckSquare, Notebook, Plus, Moon, Sun, GraduationCap, Settings, BookOpen, FileText, Search, X, Brain, Sparkles, type LucideIcon } from 'lucide-react';
import { useThemeStore } from '../store/useThemeStore';
import { usePageStore } from '../store/usePageStore';
import { useTaskStore } from '../store/useTaskStore';

const SEARCH_HISTORY_KEY = 'daytrack_search_history';
const MAX_HISTORY_ITEMS = 8;

function getSearchHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveSearchToHistory(query: string) {
  const trimmed = query.trim();
  if (!trimmed) return;

  const history = getSearchHistory().filter(item => item !== trimmed);
  history.unshift(trimmed);
  localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS)));
}

function clearSearchHistory() {
  localStorage.removeItem(SEARCH_HISTORY_KEY);
}

const navItems: { path: string; icon: LucideIcon; label: string }[] = [
  { path: '/practice', icon: Brain, label: '题库' },
  { path: '/wrong-note-summary', icon: Sparkles, label: '错题本' },
  { path: '/weakness', icon: BookOpen, label: '补弱' },
  { path: '/tasks', icon: CheckSquare, label: '任务' },
  { path: '/materials', icon: GraduationCap, label: '资料库' },
  { path: '/stats', icon: BarChart2, label: '统计' },
  { path: '/journal', icon: Notebook, label: '日志' },
];

export function Sidebar() {
  const { isDark, toggle: toggleTheme } = useThemeStore();
  const { pages, fetchPages, addPage, searchPages } = usePageStore();
  const { tasks, fetchTasks } = useTaskStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(getSearchHistory());
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    fetchPages();
  }, [fetchPages]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearch(prev => !prev);
        setSearchQuery('');
      }
      if (e.key === 'Escape') {
        setShowSearch(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchPages(searchQuery);
  }, [searchQuery, searchPages]);

  const todoCount = useMemo(() => {
    return tasks.filter(t => t.status === 'todo').length;
  }, [tasks]);

  const recentPages = useMemo(() => {
    return pages.slice(0, 3);
  }, [pages]);

  return (
    <>
      <nav className="w-56 flex flex-col py-0 z-10 flex-shrink-0 overflow-hidden" style={{ backgroundColor: 'var(--color-canvas)', borderRight: '1px solid var(--color-hairline)' }}>
        {/* 顶部品牌 */}
        <div className="flex items-center gap-2.5 px-4 h-14 flex-shrink-0" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <div className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--color-primary)' }}>
            <GraduationCap size={15} className="text-white" />
          </div>
          <span className="text-body-sm-medium tracking-tight" style={{ color: 'var(--color-ink)' }}>DayTrack</span>
        </div>

        {/* 搜索框 */}
        <div className="px-3 pt-3 pb-2 flex-shrink-0">
          <button
            onClick={() => setShowSearch(true)}
            className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-caption transition-colors"
            style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)', border: '1px solid var(--color-hairline)' }}
          >
            <Search size={13} />
            <span>搜索页面...</span>
            <span className="ml-auto text-micro px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-stone)' }}>
              ⌘K
            </span>
          </button>
        </div>

        {/* 导航列表 */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-0.5 scrollbar-thin">
          {navItems.map(({ path, icon: Icon, label }) => {
            const isActive = location.pathname === path || (
              path !== '/' && location.pathname.startsWith(path)
            );
            return (
              <NavLink key={path} to={path}>
                <div
                  className="flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                    color: isActive ? 'var(--color-ink)' : 'var(--color-charcoal)',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'var(--color-hairline-soft)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                >
                  <Icon size={16} className="flex-shrink-0" />
                  <span className="text-body-sm flex-1">{label}</span>
                  {path === '/tasks' && todoCount > 0 && (
                    <span className="min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] font-semibold text-white flex-shrink-0" style={{ backgroundColor: 'var(--color-error)' }}>
                      {todoCount > 99 ? '99+' : todoCount}
                    </span>
                  )}
                </div>
              </NavLink>
            );
          })}

          {/* 分隔线 */}
          {recentPages.length > 0 && (
            <div className="pt-3 pb-1">
              <div className="flex items-center justify-between px-3">
                <span className="text-micro" style={{ color: 'var(--color-stone)' }}>最近文档</span>
                <button
                  onClick={async () => {
                    const id = await addPage({
                      title: '无标题',
                      type: 'doc',
                      parentId: null,
                      taskId: null,
                      date: null,
                      tags: [],
                    });
                    navigate(`/doc/${id}`);
                  }}
                  className="p-0.5 rounded-sm transition-colors"
                  style={{ color: 'var(--color-stone)' }}
                >
                  <Plus size={12} />
                </button>
              </div>
              {recentPages.map(page => (
                <div
                  key={page.id}
                  onClick={() => {
                    if (page.type === 'journal') {
                      navigate(`/journal/${page.date}`);
                    } else {
                      navigate(`/doc/${page.id}`);
                    }
                  }}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-md cursor-pointer transition-colors"
                  style={{ color: 'var(--color-charcoal)' }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'var(--color-surface)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  <FileText size={12} style={{ color: 'var(--color-stone)' }} className="flex-shrink-0" />
                  <span className="text-body-sm truncate flex-1">{page.title}</span>
                </div>
              ))}
            </div>
          )}

          {/* 快速操作 */}
          <div className="pt-2">
            <button
              onClick={async () => {
                const id = await addPage({
                  title: '无标题',
                  type: 'doc',
                  parentId: null,
                  taskId: null,
                  date: null,
                  tags: [],
                });
                navigate(`/doc/${id}`);
              }}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer"
              style={{ color: 'var(--color-charcoal)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-surface)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <Plus size={16} className="flex-shrink-0" />
              <span className="text-body-sm">新建页面</span>
            </button>
          </div>
        </div>

        {/* 底部操作 */}
        <div className="flex-shrink-0 px-3 py-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
          <NavLink to="/settings">
            <div
              className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer"
              style={{ color: 'var(--color-charcoal)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-surface)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <Settings size={16} className="flex-shrink-0" />
              <span className="text-body-sm flex-1">设置</span>
            </div>
          </NavLink>

          <div
            onClick={toggleTheme}
            className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer"
            style={{ color: 'var(--color-charcoal)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-surface)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            {isDark ? <Sun size={16} className="flex-shrink-0" /> : <Moon size={16} className="flex-shrink-0" />}
            <span className="text-body-sm flex-1">{isDark ? '浅色模式' : '深色模式'}</span>
          </div>
        </div>
      </nav>

      {/* 搜索弹窗 */}
      {showSearch && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-start justify-center pt-[15vh]">
          <div className="card-base w-full max-w-lg mx-4 !p-0 overflow-hidden" style={{ boxShadow: 'var(--shadow-modal)' }}>
            <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
              <Search size={16} style={{ color: 'var(--color-steel)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    saveSearchToHistory(searchQuery);
                    setSearchHistory(getSearchHistory());
                  }
                  if (e.key === 'Escape') {
                    setShowSearch(false);
                    setSearchQuery('');
                  }
                }}
                placeholder="搜索页面..."
                className="flex-1 bg-transparent border-none outline-none text-body-md"
                style={{ color: 'var(--color-ink)' }}
                autoFocus
              />
              <button
                onClick={() => {
                  setShowSearch(false);
                  setSearchQuery('');
                }}
                className="p-1 rounded-sm"
                style={{ color: 'var(--color-steel)' }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto">
              {!searchQuery.trim() && searchHistory.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-micro" style={{ color: 'var(--color-steel)' }}>最近搜索</span>
                    <button
                      onClick={() => {
                        clearSearchHistory();
                        setSearchHistory([]);
                      }}
                      className="text-micro"
                      style={{ color: 'var(--color-steel)' }}
                    >
                      清空
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 px-2">
                    {searchHistory.map((item, index) => (
                      <button
                        key={index}
                        onClick={() => setSearchQuery(item)}
                        className="px-2 py-1 rounded-sm text-caption transition-colors"
                        style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-charcoal)' }}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.length > 0 ? (
                searchResults.map(page => (
                  <div
                    key={page.id}
                    onClick={() => {
                      if (searchQuery.trim()) {
                        saveSearchToHistory(searchQuery);
                        setSearchHistory(getSearchHistory());
                      }
                      if (page.type === 'journal') {
                        navigate(`/journal/${page.date}`);
                      } else {
                        navigate(`/doc/${page.id}`);
                      }
                      setShowSearch(false);
                      setSearchQuery('');
                    }}
                    className="flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors"
                    style={{ borderBottom: '1px solid var(--color-hairline-soft)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--color-surface)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <FileText size={14} style={{ color: 'var(--color-stone)' }} />
                    <div className="flex-1">
                      <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
                        {page.title}
                      </p>
                      <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                        {page.type === 'journal' ? `日志 · ${page.date}` : '文档'}
                      </p>
                    </div>
                  </div>
                ))
              ) : searchQuery.trim() ? (
                <div className="p-8 text-center text-caption" style={{ color: 'var(--color-steel)' }}>
                  未找到匹配的页面
                </div>
              ) : !searchHistory.length ? (
                <div className="p-8 text-center text-caption" style={{ color: 'var(--color-steel)' }}>
                  输入关键词搜索页面
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
