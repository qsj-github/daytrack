import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { format, addDays, subDays } from 'date-fns';
import { ChevronLeft, ChevronRight, Calendar, Search, X, Tag, FileText } from 'lucide-react';
import { useJournalStore } from '../store/useJournalStore';
import { usePageStore } from '../store/usePageStore';
import { useTaskStore } from '../store/useTaskStore';
import { BlockEditor } from '../components/BlockEditor';
import { DailySnapshot } from '../components/DailySnapshot';

// 标签颜色预设（与 TaskFilter 保持一致）
const TAG_COLOR_OPTIONS = [
  { key: 'blue',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
] as const;

export function JournalPage() {
  const { date: dateParam } = useParams<{ date?: string }>();
  const navigate = useNavigate();
  const { loadPage, savePage, currentPage } = useJournalStore();
  const { pages, filter, setFilter } = usePageStore();
  const { tags: allTags } = useTaskStore();

  const today = format(new Date(), 'yyyy-MM-dd');
  const currentDate = dateParam || today;
  const [isSaving, setIsSaving] = useState(false);

  // 获取当前日期的页面对象（用于显示标签）
  const currentPageObj = pages.find(p => p.date === currentDate);

  useEffect(() => {
    loadPage(currentDate);
  }, [currentDate, loadPage]);

  // 验证日期并自动跳转
  useEffect(() => {
    if (!dateParam) {
      navigate(`/journal/${today}`, { replace: true });
    } else if (currentDate > today) {
      navigate(`/journal/${today}`, { replace: true });
    }
  }, [dateParam, currentDate, today, navigate]);

  // 自动保存防抖
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (currentPage?.blocks && currentPage.blocks.length > 0) {
        setIsSaving(true);
        await savePage(currentPage.date, currentPage.blocks);
        setIsSaving(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [currentPage?.blocks, currentPage?.date, savePage]);

  // 导航处理
  const goToPrevDay = () => {
    const prevDate = format(subDays(new Date(currentDate), 1), 'yyyy-MM-dd');
    navigate(`/journal/${prevDate}`);
  };

  const goToNextDay = () => {
    if (currentDate < today) {
      const nextDate = format(addDays(new Date(currentDate), 1), 'yyyy-MM-dd');
      navigate(`/journal/${nextDate}`);
    }
  };

  // 判断是否只读模式（历史日期）
  const isReadOnly = currentDate !== today;

  // 筛选：只显示日志类型页面
  const journalPages = useMemo(() => {
    return pages.filter(p => p.type === 'journal');
  }, [pages]);

  // 搜索 + 标签筛选
  const filteredJournalPages = useMemo(() => {
    return journalPages.filter(page => {
      // 1. 标签筛选
      if (filter.tags.length > 0) {
        const hasMatchingTag = page.tags?.some(tagId => filter.tags.includes(tagId));
        if (!hasMatchingTag) return false;
      }

      // 2. 搜索文本（标题/日期）
      if (filter.searchText.trim()) {
        const query = filter.searchText.toLowerCase().trim();
        if (!page.title.toLowerCase().includes(query)) return false;
      }

      return true;
    });
  }, [journalPages, filter.tags, filter.searchText]);

  // 标签统计
  const tagStats = useMemo(() => {
    const stats: Record<string, number> = {};
    journalPages.forEach(page => {
      page.tags?.forEach(tagId => {
        stats[tagId] = (stats[tagId] || 0) + 1;
      });
    });
    return stats;
  }, [journalPages]);

  // 切换标签筛选
  const handleToggleTag = (tagId: string) => {
    if (filter.tags.includes(tagId)) {
      setFilter({ tags: filter.tags.filter(id => id !== tagId) });
    } else {
      setFilter({ tags: [...filter.tags, tagId] });
    }
  };

  // 清除筛选
  const clearFilters = () => {
    setFilter({ tags: [], searchText: '' });
  };

  const hasActiveFilters = filter.tags.length > 0 || filter.searchText.trim();

  return (
    <div className="max-w-4xl mx-auto p-10 space-y-6">
      {/* 日期导航 */}
      <div className="flex items-center justify-between">
        <button
          onClick={goToPrevDay}
          className="p-3 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-2xl transition-colors text-gray-500"
        >
          <ChevronLeft size={24} />
        </button>

        <div className="flex items-center gap-3">
          <Calendar size={20} className="text-gray-400" />
          <span className="text-lg font-bold text-gray-900 dark:text-gray-100">
            {currentDate}
            {currentDate === today && <span className="ml-2 text-sm font-normal text-primary-500">(今天)</span>}
          </span>
        </div>

        <button
          onClick={goToNextDay}
          disabled={currentDate === today}
          className="p-3 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-2xl transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-gray-500"
        >
          <ChevronRight size={24} />
        </button>
      </div>

      {/* 筛选栏 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-4 space-y-4">
        {/* 搜索框 */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={filter.searchText}
            onChange={(e) => setFilter({ searchText: e.target.value })}
            placeholder="搜索日志内容..."
            className="w-full pl-9 pr-9 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          {filter.searchText && (
            <button
              onClick={() => setFilter({ searchText: '' })}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* 标签筛选 */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-gray-500 flex items-center gap-1">
              <Tag size={12} />
              标签
            </span>
            {allTags.map(tag => {
              const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
              const isSelected = filter.tags.includes(tag.id);
              const count = tagStats[tag.id] || 0;
              return (
                <button
                  key={tag.id}
                  onClick={() => handleToggleTag(tag.id)}
                  className={`
                    inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium border transition-all
                    ${isSelected
                      ? 'ring-2 ring-offset-1 ring-blue-400 ' + colorOption.class
                      : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}
                  `}
                  title={`${tag.name} · ${count} 篇日志`}
                >
                  <Tag size={10} />
                  {tag.name}
                  <span className="text-gray-400">({count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 筛选统计 + 清除 */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">
              找到 <span className="font-medium text-gray-900 dark:text-gray-100">{filteredJournalPages.length}</span> 篇日志
              {filter.tags.length > 0 && ` · 标签: ${filter.tags.length} 个`}
              {filter.searchText && ` · 搜索: "${filter.searchText}"`}
            </span>
            <button
              onClick={clearFilters}
              className="text-gray-400 hover:text-gray-600 flex items-center gap-1"
            >
              <X size={12} />
              清除筛选
            </button>
          </div>
        )}
      </div>

      {/* 筛选结果：其他日志列表（仅当有筛选时显示） */}
      {hasActiveFilters && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-gray-500 uppercase tracking-wider">
            匹配的日志
          </h3>
          {filteredJournalPages.length > 0 ? (
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
              {filteredJournalPages
                .filter(p => p.date !== currentDate)
                .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
                .slice(0, 10)
                .map(page => (
                  <button
                    key={page.id}
                    onClick={() => navigate(`/journal/${page.date}`)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Calendar size={16} className="text-gray-400" />
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {page.date}
                      </span>
                      {page.tags && page.tags.length > 0 && (
                        <div className="flex items-center gap-1">
                          {page.tags.slice(0, 2).map(tagId => {
                            const tag = allTags.find(t => t.id === tagId);
                            if (!tag) return null;
                            const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
                            return (
                              <span
                                key={tagId}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${colorOption.class}`}
                              >
                                {tag.name}
                              </span>
                            );
                          })}
                          {page.tags.length > 2 && (
                            <span className="text-xs text-gray-400">+{page.tags.length - 2}</span>
                          )}
                        </div>
                      )}
                    </div>
                    <ChevronRight size={16} className="text-gray-400" />
                  </button>
                ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-8 text-center">
              <FileText size={32} className="mx-auto text-gray-300 mb-2" />
              <p className="text-sm text-gray-500">未找到匹配的日志</p>
            </div>
          )}
        </div>
      )}

      {/* 快照卡片 */}
      <DailySnapshot date={currentDate} />

      {/* 当前日志的标签显示 */}
      {currentPageObj && currentPageObj.tags && currentPageObj.tags.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-gray-500">当前标签:</span>
          {currentPageObj.tags.map(tagId => {
            const tag = allTags.find(t => t.id === tagId);
            if (!tag) return null;
            const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
            return (
              <span
                key={tagId}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${colorOption.class}`}
              >
                <Tag size={10} />
                {tag.name}
              </span>
            );
          })}
        </div>
      )}

      {/* BlockNote 编辑器 */}
      <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 overflow-hidden relative">
        {isSaving && (
          <div className="absolute top-4 right-4 text-xs text-gray-400 animate-pulse z-10">
            保存中...
          </div>
        )}
        {currentPage && (
          <BlockEditor
            content={currentPage.blocks || []}
            onChange={(blocks) => {
              // update local state so debouncer triggers
              useJournalStore.setState(state => {
                if (state.currentPage) {
                  return { currentPage: { ...state.currentPage, blocks } };
                }
                return state;
              });
            }}
            editable={!isReadOnly}
          />
        )}
      </div>
    </div>
  );
}