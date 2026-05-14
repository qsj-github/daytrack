import { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { BarChart2, CheckSquare, Notebook, Plus, Moon, Sun, GraduationCap, Settings, BookOpen, ChevronRight, ChevronDown, FileText, Search, X, Brain, Sparkles, Shield, type LucideIcon } from 'lucide-react';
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

export function Sidebar() {
  const { isDark, toggle: toggleTheme } = useThemeStore();
  const { pages, expandedIds, fetchPages, toggleExpand, addPage, searchPages } = usePageStore();
  const { tasks, fetchTasks } = useTaskStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(getSearchHistory());
  const navigate = useNavigate();

  useEffect(() => {
    fetchPages();
  }, [fetchPages]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchPages(searchQuery);
  }, [searchQuery, searchPages]);

  const todoCount = useMemo(() => {
    return tasks.filter(t => t.status === 'todo').length;
  }, [tasks]);

  const getChildPages = (parentId: string) => {
    return pages.filter(p => p.parentId === parentId);
  };

  const navItems: { path: string; icon: LucideIcon; label: string; }[] = [
    { path: '/knowledge', icon: BookOpen, label: '知识库' },
    { path: '/practice', icon: Brain, label: 'AI 刷题' },
    { path: '/wrong-note-summary', icon: Sparkles, label: '错题本' },
    { path: '/weakness', icon: Shield, label: '补弱计划' },
    { path: '/tasks', icon: CheckSquare, label: '任务' },
    { path: '/materials', icon: GraduationCap, label: '资料库' },
    { path: '/stats', icon: BarChart2, label: '统计' },
    { path: '/journal', icon: Notebook, label: '日志' },
  ];

  const renderPageNode = (page: typeof pages[0], depth = 0) => {
    const children = getChildPages(page.id);
    const hasChildren = children.length > 0;
    const isExpanded = expandedIds.has(page.id);

    return (
      <div key={page.id}>
        <div
          className="flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer group transition-colors duration-100"
          style={{ marginLeft: depth > 0 ? '16px' : '0' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--color-surface)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
          onClick={() => {
            if (page.type === 'journal') {
              navigate(`/journal/${page.date}`);
            } else {
              navigate(`/doc/${page.id}`);
            }
          }}
        >
          {hasChildren && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(page.id);
              }}
              className="p-0.5"
              style={{ color: 'var(--color-stone)' }}
            >
              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          )}
          {!hasChildren && <span className="w-4" />}

          <FileText size={12} style={{ color: 'var(--color-stone)' }} className="flex-shrink-0" />
          <span className="text-body-sm truncate flex-1" style={{ color: 'var(--color-charcoal)' }}>
            {page.title}
          </span>

          {page.type === 'doc' && depth === 0 && (
            <button
              onClick={async (e) => {
                e.stopPropagation();
                const id = await addPage({
                  title: '无标题子文档',
                  type: 'doc',
                  parentId: page.id,
                  taskId: null,
                  date: null,
                  tags: [],
                });
                toggleExpand(page.id);
                navigate(`/doc/${id}`);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded-sm transition-all"
              style={{ color: 'var(--color-steel)' }}
            >
              <Plus size={12} />
            </button>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div>
            {children.map(child => renderPageNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <nav className="w-14 flex flex-col items-center py-4 gap-4 z-10 flex-shrink-0" style={{ backgroundColor: 'var(--color-canvas)', borderRight: '1px solid var(--color-hairline)' }}>
        <button
          onClick={() => navigate('/knowledge')}
          className="w-8 h-8 rounded-md flex items-center justify-center transition-colors"
          style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-on-dark)' }}
        >
          <GraduationCap size={16} />
        </button>

        <div className="flex flex-col gap-0.5 flex-1">
          {navItems.map(({ path, icon: Icon, label }) => (
            <NavLink key={path} to={path} title={label}>
              {({ isActive }) => (
                <div
                  className="relative w-8 h-8 rounded-md flex items-center justify-center transition-colors duration-100"
                  style={{
                    backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                    color: isActive
                        ? 'var(--color-ink)'
                        : 'var(--color-steel)',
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
                  <Icon size={16} />
                  {path === '/tasks' && todoCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] rounded-full flex items-center justify-center text-[9px] font-semibold text-white" style={{ backgroundColor: 'var(--color-error)' }}>
                      {todoCount > 99 ? '99+' : todoCount}
                    </span>
                  )}
                </div>
              )}
            </NavLink>
          ))}
        </div>

        <div className="flex flex-col items-center gap-1">
          <NavLink to="/settings" title="设置">
            {({ isActive }) => (
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center transition-colors duration-100"
                style={{
                  backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                  color: isActive ? 'var(--color-ink)' : 'var(--color-steel)',
                }}
              >
                <Settings size={16} />
              </div>
            )}
          </NavLink>

          <button
            onClick={toggleTheme}
            className="w-8 h-8 rounded-md flex items-center justify-center transition-colors duration-100"
            style={{ color: 'var(--color-steel)' }}
            title={isDark ? "切换到浅色模式" : "切换到深色模式"}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            onClick={() => navigate('/materials?action=add')}
            className="w-8 h-8 rounded-md flex items-center justify-center transition-all hover:scale-105 active:scale-95"
            style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-on-dark)' }}
            title="添加资料"
          >
            <Plus size={16} />
          </button>
        </div>
      </nav>

      {showSearch && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-start justify-center pt-20">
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
                }}
                placeholder="搜索页面..."
                className="flex-1 bg-transparent border-none outline-none text-body-md placeholder-muted"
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
