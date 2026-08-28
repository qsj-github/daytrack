import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { Tag, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { type MaterialDifficulty, type MaterialStatus } from '../types';

const TAG_COLOR_OPTIONS = [
  { key: 'blue',   bg: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' },
  { key: 'green',  bg: 'var(--card-tint-mint)', color: 'var(--color-success)' },
  { key: 'red',    bg: 'var(--card-tint-rose)', color: 'var(--color-error)' },
  { key: 'yellow', bg: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' },
  { key: 'purple', bg: 'var(--card-tint-lavender)', color: 'var(--color-brand-purple-800)' },
  { key: 'pink',   bg: 'var(--card-tint-rose)', color: 'var(--color-brand-pink-deep)' },
  { key: 'gray',   bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' },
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
          className="pill-tab"
          style={
            filterDifficulty === d.value
              ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' }
              : undefined
          }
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
            className="pill-tab"
            style={
              filterStatus === s.value
                ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' }
                : undefined
            }
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* 标签筛选 */}
      <div className="relative">
        <button
          onClick={() => setShowTags(!showTags)}
          className="pill-tab"
          style={
            filterTags.length > 0
              ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' }
              : undefined
          }
        >
          <Tag size={12} />
          标签 {filterTags.length > 0 && `(${filterTags.length})`}
          <ChevronDown size={12} />
        </button>

        {showTags && (
          <div className="absolute top-full left-0 mt-1 card-base !p-2 shadow-modal z-20 min-w-[200px]">
            {tags.length === 0 ? (
              <p className="text-caption p-2" style={{ color: 'var(--color-steel)' }}>暂无标签</p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {tags.map(tag => {
                  const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color)
                    ?? { key: 'gray', bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' };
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
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-caption-bold transition-all"
                      style={{
                        backgroundColor: colorOption.bg,
                        color: colorOption.color,
                        opacity: isSelected ? 1 : 0.6,
                        boxShadow: isSelected ? `0 0 0 2px var(--color-primary)` : 'none',
                      }}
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

      {hasActiveFilter && (
        <button
          onClick={clearAll}
          className="text-caption"
          style={{ color: 'var(--color-steel)' }}
        >
          清除筛选
        </button>
      )}
    </div>
  );
}
