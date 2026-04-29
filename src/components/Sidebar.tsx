import { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Layout, BarChart2, CheckSquare, Notebook, Plus, Moon, Sun, GraduationCap, Globe, Settings, BookOpen, ChevronRight, ChevronDown, FileText, Search, X, Brain } from 'lucide-react';
import { useThemeStore } from '../store/useThemeStore';
import { usePageStore } from '../store/usePageStore';
import { useTaskStore } from '../store/useTaskStore';
import { TemplateSelector } from './TemplateSelector';
import { PAGE_TEMPLATES, PageTemplate } from '../types';
import { format, parseISO } from 'date-fns';
import { zhCN } from 'date-fns/locale';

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
  const { pages, expandedIds, fetchPages, toggleExpand, addPage, searchPages, savePageContent } = usePageStore();
  const { tasks, fetchTasks } = useTaskStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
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

  const journalGroups = useMemo(() => {
    const journalPages = pages.filter(p => p.type === 'journal');
    const groups: Record<string, typeof journalPages> = {};

    journalPages.forEach(page => {
      if (!page.date) return;
      const monthKey = page.date.substring(0, 7);
      if (!groups[monthKey]) {
        groups[monthKey] = [];
      }
      groups[monthKey].push(page);
    });

    return Object.entries(groups)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([monthKey, monthPages]) => ({
        key: monthKey,
        label: format(parseISO(`${monthKey}-01`), 'yyyy年M月', { locale: zhCN }),
        pages: monthPages.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      }));
  }, [pages]);

  const docPages = useMemo(() => {
    return pages.filter(p => p.type === 'doc' && !p.parentId);
  }, [pages]);

  const todoCount = useMemo(() => {
    return tasks.filter(t => t.status === 'todo').length;
  }, [tasks]);

  const getChildPages = (parentId: string) => {
    return pages.filter(p => p.parentId === parentId);
  };

  const navItems = [
    { path: '/', icon: Layout, label: '仪表盘' },
    { path: '/knowledge', icon: BookOpen, label: '考研知识库' },
    { path: '/practice', icon: Brain, label: 'AI 刷题' },
    { path: '/wrong-notes', icon: BarChart2, label: '错题本' },
    { path: '/tasks', icon: CheckSquare, label: '任务' },
    { path: '/materials', icon: GraduationCap, label: '资料库' },
    { path: '/tracker', icon: Globe, label: '应用时间' },
    { path: '/stats', icon: BarChart2, label: '统计', disabled: true },
    { path: '/journal', icon: Notebook, label: '日志' },
  ];

  const handleCreateDoc = async () => {
    setShowTemplateSelector(true);
  };

  const handleSelectTemplate = async (template: PageTemplate, taskId: string | null) => {
    const id = await addPage({
      title: template.name === '笔记' ? '无标题笔记' : template.name,
      type: 'doc',
      parentId: null,
      taskId: taskId,
      date: null,
      tags: [],
    });

    if (template.blocks.length > 0) {
      await savePageContent(id, template.blocks);
    }

    setShowTemplateSelector(false);
    navigate(`/doc/${id}`);
  };

  const renderPageNode = (page: typeof pages[0], depth = 0) => {
    const children = getChildPages(page.id);
    const hasChildren = children.length > 0;
    const isExpanded = expandedIds.has(page.id);

    return (
      <div key={page.id}>
        <div
          className={`flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 group ${
            depth > 0 ? 'ml-4' : ''
          }`}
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
              className="p-0.5 text-gray-400 hover:text-gray-600"
            >
              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
          {!hasChildren && <span className="w-5" />}

          <FileText size={14} className="text-gray-400 flex-shrink-0" />
          <span className="text-sm text-gray-700 dark:text-gray-300 truncate flex-1">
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
              className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-primary-600"
            >
              <Plus size={14} />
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
      <nav className="w-20 bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800 flex flex-col items-center py-8 gap-10 z-10">
        {/* Logo */}
        <div className="w-12 h-12 bg-primary-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-primary-200 dark:shadow-none">
          <GraduationCap size={28} />
        </div>

        {/* 导航按钮组 */}
        <div className="flex flex-col gap-8 flex-1">
          {navItems.map(({ path, icon: Icon, label, disabled }) => (
            <NavLink key={path} to={disabled ? '#' : path} title={disabled ? `${label} (建设中)` : label}>
              {({ isActive }) => (
                <button
                  disabled={disabled}
                  className={`relative p-3 rounded-2xl transition-all ${
                    disabled
                      ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed opacity-50'
                      : isActive
                        ? 'text-primary-600 bg-primary-50 dark:bg-primary-900/20 shadow-sm hover:scale-105 active:scale-95'
                        : 'text-gray-400 dark:text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:scale-105 active:scale-95'
                  }`}
                >
                  <Icon size={24} />
                  {path === '/tasks' && todoCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                      {todoCount > 99 ? '99+' : todoCount}
                    </span>
                  )}
                </button>
              )}
            </NavLink>
          ))}

          {/* 新建笔记 */}
          <div className="relative group">
            <button
              onClick={handleCreateDoc}
              className="p-3 rounded-2xl transition-all hover:scale-105 active:scale-95 text-gray-400 dark:text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20"
              title="新建笔记"
            >
              <FileText size={24} />
            </button>
          </div>
        </div>

        {/* 底部控制组 */}
        <div className="flex flex-col items-center gap-6">
          {/* 设置按钮 */}
          <NavLink to="/settings" title="设置">
            {({ isActive }) => (
              <button
                className={`p-3 rounded-2xl transition-all hover:scale-105 active:scale-95 ${
                  isActive
                    ? 'text-primary-600 bg-primary-50 dark:bg-primary-900/20 shadow-sm'
                    : 'text-gray-400 dark:text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20'
                }`}
              >
                <Settings size={24} />
              </button>
            )}
          </NavLink>

          <button
            onClick={toggleTheme}
            className="p-3 text-gray-400 dark:text-gray-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-2xl transition-all active:scale-90"
            title={isDark ? "切换到浅色模式" : "切换到深色模式"}
          >
            {isDark ? <Sun size={24} /> : <Moon size={24} />}
          </button>

          <button
            onClick={() => navigate('/materials?action=add')}
            className="w-12 h-12 bg-primary-600 hover:bg-primary-700 rounded-full flex items-center justify-center text-white shadow-xl shadow-primary-200 dark:shadow-none transition-all hover:scale-110 active:scale-90"
            title="添加资料"
          >
            <Plus size={28} />
          </button>
        </div>
      </nav>

      {/* 搜索面板 */}
      {showSearch && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-start justify-center pt-20">
          <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-lg mx-4 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-gray-100 dark:border-gray-800">
              <Search size={20} className="text-gray-400" />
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
                className="flex-1 bg-transparent border-none outline-none text-gray-900 dark:text-gray-100 placeholder-gray-400"
                autoFocus
              />
              <button
                onClick={() => {
                  setShowSearch(false);
                  setSearchQuery('');
                }}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto">
              {!searchQuery.trim() && searchHistory.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-xs text-gray-400 font-medium">最近搜索</span>
                    <button
                      onClick={() => {
                        clearSearchHistory();
                        setSearchHistory([]);
                      }}
                      className="text-xs text-gray-400 hover:text-gray-600"
                    >
                      清空
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 px-2">
                    {searchHistory.map((item, index) => (
                      <button
                        key={index}
                        onClick={() => setSearchQuery(item)}
                        className="px-2 py-1 text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700"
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
                    className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                  >
                    <FileText size={16} className="text-gray-400" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {page.title}
                      </p>
                      <p className="text-xs text-gray-400">
                        {page.type === 'journal' ? `日志 · ${page.date}` : '文档'}
                      </p>
                    </div>
                  </div>
                ))
              ) : searchQuery.trim() ? (
                <div className="p-8 text-center text-gray-400 text-sm">
                  未找到匹配的页面
                </div>
              ) : !searchHistory.length ? (
                <div className="p-8 text-center text-gray-400 text-sm">
                  输入关键词搜索页面
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* 模板选择器 */}
      {showTemplateSelector && (
        <TemplateSelector
          onSelect={handleSelectTemplate}
          onClose={() => setShowTemplateSelector(false)}
        />
      )}
    </>
  );
}
