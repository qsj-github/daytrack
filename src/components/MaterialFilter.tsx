import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { Tag, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { type MaterialDifficulty, type MaterialStatus } from '../types';

const TAG_COLOR_OPTIONS = [
  { key: 'blue',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
];

export function MaterialFilter() {
  const { filterTags, filterDifficulty, filterStatus, setFilterTags, setFilterDifficulty, setFilterStatus } = useMaterialStore();
  const { tags } = useTaskStore();
  const [showTags, setShowTags] = useState(false);

  const difficulties: { value: MaterialDifficulty; label: string }[] = [
    { value: 'beginner', label: '入门' },
    { value: 'intermediate', label: '进阶' },
    { value: 'advanced', label: '高级' },
  ];

  const statuses: { value: MaterialStatus; label: string }[] = [
    { value: 'not-started', label: '未开始' },
    { value: 'in-progress', label: '进行中' },
    { value: 'completed', label: '已完成' },
  ];

  const hasActiveFilter = filterTags.length > 0 || filterDifficulty !== null || filterStatus !== null;

  const clearAll = () => {
    setFilterTags([]);
    setFilterDifficulty(null);
    setFilterStatus(null);
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* 难度筛选 */}
      <div className="flex items-center gap-1">
        {difficulties.map(d => (
          <button
            key={d.value}
            onClick={() => setFilterDifficulty(filterDifficulty === d.value ? null : d.value)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
              filterDifficulty === d.value
                ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400 ring-1 ring-primary-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* 状态筛选 */}
      <div className="flex items-center gap-1">
        {statuses.map(s => (
          <button
            key={s.value}
            onClick={() => setFilterStatus(filterStatus === s.value ? null : s.value)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
              filterStatus === s.value
                ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400 ring-1 ring-primary-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* 标签筛选 */}
      <div className="relative">
        <button
          onClick={() => setShowTags(!showTags)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
            filterTags.length > 0
              ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400 ring-1 ring-primary-300'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
          }`}
        >
          <Tag size={12} />
          标签 {filterTags.length > 0 && `(${filterTags.length})`}
          <ChevronDown size={12} />
        </button>

        {showTags && (
          <div className="absolute top-full left-0 mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-2 shadow-lg z-20 min-w-[200px]">
            {tags.length === 0 ? (
              <p className="text-xs text-gray-400 p-2">暂无标签</p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {tags.map(tag => {
                  const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
                  const isSelected = filterTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      onClick={() => {
                        setFilterTags(
                          isSelected
                            ? filterTags.filter(id => id !== tag.id)
                            : [...filterTags, tag.id]
                        );
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium border transition-all ${
                        isSelected
                          ? 'ring-2 ring-offset-1 ring-primary-400 ' + colorOption.class
                          : colorOption.class + ' opacity-60'
                      }`}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 清除筛选 */}
      {hasActiveFilter && (
        <button
          onClick={clearAll}
          className="px-2.5 py-1 rounded-full text-xs font-medium text-gray-400 hover:text-red-500 transition-colors"
        >
          清除筛选
        </button>
      )}
    </div>
  );
}
