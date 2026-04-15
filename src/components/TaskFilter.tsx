import { useState, useEffect } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { X, Tag } from 'lucide-react';
import { isWithinInterval, parseISO, startOfWeek, endOfWeek } from 'date-fns';

// 标签颜色预设
const TAG_COLOR_OPTIONS = [
  { key: 'blue',   label: '蓝色',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  label: '绿色',   class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    label: '红色',   class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', label: '黄色',   class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', label: '紫色',   class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   label: '粉色',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   label: '灰色',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
] as const;

interface TagSelectorProps {
  selectedTagIds: string[];
  onChange: (tagIds: string[]) => void;
}

/**
 * 标签选择器组件
 * 📌 前端原理：多选框组 + 标签颜色预览 + 去重逻辑
 */
function TagSelector({ selectedTagIds, onChange }: TagSelectorProps) {
  const { tags, fetchTags, createTag } = useTaskStore();
  const [newTagName, setNewTagName] = useState('');

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  const handleToggleTag = (tagId: string) => {
    if (selectedTagIds.includes(tagId)) {
      // 取消选中：过滤掉该 tagId
      onChange(selectedTagIds.filter(id => id !== tagId));
    } else {
      // 选中：追加到数组
      onChange([...selectedTagIds, tagId]);
    }
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;
    try {
      await createTag(newTagName.trim(), 'blue');  // 默认蓝色
      setNewTagName('');
    } catch (err) {
      console.error('创建标签失败:', err);
    }
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* 现有标签列表 */}
      {tags.map(tag => {
        const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
        const isSelected = selectedTagIds.includes(tag.id);
        return (
          <button
            key={tag.id}
            onClick={() => handleToggleTag(tag.id)}
            className={`
              inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all
              ${isSelected
                ? 'ring-2 ring-offset-1 ring-blue-400 ' + colorOption.class
                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}
            `}
            title="点击筛选该标签"
          >
            <Tag size={10} />
            {tag.name}
          </button>
        );
      })}

      {/* 新建标签输入框 */}
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={newTagName}
          onChange={e => setNewTagName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleCreateTag()}
          placeholder="+ 新建标签"
          className="w-24 px-2 py-1 text-xs border border-gray-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
      </div>
    </div>
  );
}

interface StatusFilterProps {
  value: 'all' | 'todo' | 'in-progress' | 'done';
  onChange: (v: 'all' | 'todo' | 'in-progress' | 'done') => void;
}

/**
 * 状态筛选器
 * 📌 前端原理：单选按钮组，受控组件
 */
function StatusFilter({ value, onChange }: StatusFilterProps) {
  const options = [
    { key: 'all',      label: '全部' },
    { key: 'todo',     label: '待办' },
    { key: 'in-progress', label: '进行中' },
    { key: 'done',     label: '已完成' },
  ] as const;

  return (
    <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
      {options.map(opt => (
        <button
          key={opt.key}
          onClick={() => onChange(opt.key)}
          className={`
            px-3 py-1 rounded-md text-xs font-medium transition-all
            ${value === opt.key
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'}
          `}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

interface PriorityFilterProps {
  value: 'all' | 'low' | 'medium' | 'high';
  onChange: (v: 'all' | 'low' | 'medium' | 'high') => void;
}

/**
 * 优先级筛选器
 */
function PriorityFilter({ value, onChange }: PriorityFilterProps) {
  const options = [
    { key: 'all',    label: '全部优先级', class: 'bg-gray-100 text-gray-700 border-gray-200' },
    { key: 'high',   label: '高优先级',   class: 'bg-red-100 text-red-700 border-red-200' },
    { key: 'medium', label: '中优先级',   class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
    { key: 'low',    label: '低优先级',   class: 'bg-green-100 text-green-700 border-green-200' },
  ] as const;

  return (
    <div className="flex items-center gap-1">
      {options.map(opt => (
        <button
          key={opt.key}
          onClick={() => onChange(opt.key)}
          className={`
            px-3 py-1 rounded-md text-xs font-medium transition-all border
            ${value === opt.key
              ? `${opt.class} border-current shadow-sm`
              : 'bg-gray-50 text-gray-500 border-transparent hover:bg-gray-100'}
          `}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

interface DueDateFilterProps {
  value: 'all' | 'thisWeek' | 'overdue';
  onChange: (v: 'all' | 'thisWeek' | 'overdue') => void;
}

/**
 * 截止日期筛选器
 * 📌 前端原理：日期计算（本周、已过期）
 */
function DueDateFilter({ value, onChange }: DueDateFilterProps) {
  const options = [
    { key: 'all',      label: '全部日期' },
    { key: 'thisWeek', label: '本周到期' },
    { key: 'overdue',  label: '已过期' },
  ] as const;

  return (
    <div className="flex items-center gap-1">
      {options.map(opt => (
        <button
          key={opt.key}
          onClick={() => onChange(opt.key)}
          className={`
            px-3 py-1 rounded-md text-xs font-medium transition-all
            ${value === opt.key
              ? 'bg-indigo-100 text-indigo-700'
              : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}
          `}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 任务筛选器总组件
 * 包含：状态、优先级、标签、截止日期 四个筛选维度
 */
export function TaskFilter() {
  const { filter, setFilter, tasks } = useTaskStore();

  // 📌 内存筛选逻辑（前端核心）
  // 为什么不在数据库层筛选？因为本地 Dexie 的复合索引能力有限，先拿全量数据再内存筛选更灵活
  const filteredTasks = tasks.filter(task => {
    // 1. 状态筛选
    if (filter.status !== 'all' && task.status !== filter.status) {
      return false;
    }

    // 2. 优先级筛选
    if (filter.priority !== 'all' && task.priority !== filter.priority) {
      return false;
    }

    // 3. 标签筛选：任务需要包含「任一」选中的标签（OR 逻辑）
    // 📌 思考：这里用「任一」还是「全部」？
    // 答：用任一更符合用户直觉——选了「工作」和「紧急」，只要符合任一就显示
    if (filter.tags.length > 0 && !filter.tags.some(tagId => task.tags.includes(tagId))) {
      return false;
    }

    // 4. 截止日期筛选
    if (filter.dueDate !== 'all' && task.dueDate) {
      const dueDate = parseISO(task.dueDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (filter.dueDate === 'thisWeek') {
        const weekStart = startOfWeek(today, { weekStartsOn: 1 });
        const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
        if (!isWithinInterval(dueDate, { start: weekStart, end: weekEnd })) {
          return false;
        }
      } else if (filter.dueDate === 'overdue') {
        if (dueDate >= today) {
          return false;
        }
      }
    }

    return true;
  });

  return (
    <div className="mb-6 space-y-4">
      {/* 第一行：状态 + 优先级 + 截止日期 */}
      <div className="flex items-center gap-4 flex-wrap">
        <StatusFilter value={filter.status} onChange={v => setFilter({ status: v })} />
        <PriorityFilter value={filter.priority} onChange={v => setFilter({ priority: v })} />
        <DueDateFilter value={filter.dueDate} onChange={v => setFilter({ dueDate: v })} />

        {/* 统计信息 */}
        <div className="ml-auto text-sm text-gray-500">
          共 {filteredTasks.length} 个任务
          {filter.tags.length > 0 && ` · 标签: ${filter.tags.length} 个`}
        </div>
      </div>

      {/* 第二行：标签筛选（单独一行，因为可能较长） */}
      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-gray-500 uppercase">标签筛选:</span>
        <TagSelector
          selectedTagIds={filter.tags}
          onChange={tagIds => setFilter({ tags: tagIds })}
        />
        {filter.tags.length > 0 && (
          <button
            onClick={() => setFilter({ tags: [] })}
            className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1"
          >
            <X size={12} />
            清除
          </button>
        )}
      </div>
    </div>
  );
}
