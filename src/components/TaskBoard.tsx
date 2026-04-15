import { useState, useMemo } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { Task } from '../types';
import { LayoutGrid, List } from 'lucide-react';
import { TaskKanban } from './TaskKanban';
import { TaskList } from './TaskList';

type GroupBy = 'status' | 'priority' | 'dueDate';

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'status', label: '按状态' },
  { value: 'priority', label: '按优先级' },
  { value: 'dueDate', label: '按截止日期' },
];

interface TaskBoardProps {
  onEdit: (task: Task) => void;
}

export function TaskBoard({ onEdit }: TaskBoardProps) {
  const { tasks, filter, setFilter, updateTask } = useTaskStore();
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>(() => {
    const saved = localStorage.getItem('taskViewMode');
    return (saved as 'list' | 'kanban') || 'list';
  });
  const [groupBy, setGroupBy] = useState<GroupBy>(() => {
    const saved = localStorage.getItem('taskGroupBy');
    return (saved as GroupBy) || 'status';
  });

  // 持久化视图设置
  const handleViewModeChange = (mode: 'list' | 'kanban') => {
    setViewMode(mode);
    localStorage.setItem('taskViewMode', mode);
  };

  const handleGroupByChange = (value: GroupBy) => {
    setGroupBy(value);
    localStorage.setItem('taskGroupBy', value);
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      // 1. 状态筛选
      if (filter.status !== 'all' && task.status !== filter.status) return false;

      // 2. 优先级筛选
      if (filter.priority !== 'all' && task.priority !== filter.priority) return false;

      // 3. 标签筛选：任务需要包含「任一」选中的标签（OR 逻辑）
      if (filter.tags.length > 0 && !filter.tags.some(tagId => task.tags.includes(tagId))) {
        return false;
      }

      // 4. 截止日期筛选
      if (filter.dueDate !== 'all' && task.dueDate) {
        const dueDate = new Date(task.dueDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        if (filter.dueDate === 'thisWeek') {
          const weekStart = new Date(today);
          weekStart.setDate(today.getDate() - today.getDay() + 1); // 周一
          const weekEnd = new Date(weekStart);
          weekEnd.setDate(weekStart.getDate() + 6);
          if (dueDate < weekStart || dueDate > weekEnd) return false;
        } else if (filter.dueDate === 'overdue') {
          if (dueDate >= today) return false;
        }
      }

      return true;
    });
  }, [tasks, filter]);

  return (
    <div className="space-y-4">
      {/* 视图切换工具栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {/* 筛选器 */}
          <select
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value as Task['status'] | 'all' })}
            className="px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">全部状态</option>
            <option value="todo">待办</option>
            <option value="in-progress">进行中</option>
            <option value="done">已完成</option>
          </select>

          <select
            value={filter.priority}
            onChange={(e) => setFilter({ priority: e.target.value as Task['priority'] | 'all' })}
            className="px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">所有优先级</option>
            <option value="high">🔴 高</option>
            <option value="medium">🟡 中</option>
            <option value="low">🟢 低</option>
          </select>

          <select
            value={filter.dueDate}
            onChange={(e) => setFilter({ dueDate: e.target.value as 'all' | 'thisWeek' | 'overdue' })}
            className="px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">所有时间</option>
            <option value="thisWeek">未来7天</option>
            <option value="overdue">已过期</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {/* 分组选择（仅看板模式） */}
          {viewMode === 'kanban' && (
            <select
              value={groupBy}
              onChange={(e) => handleGroupByChange(e.target.value as GroupBy)}
              className="px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              {GROUP_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}

          {/* 视图切换按钮 */}
          <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
            <button
              onClick={() => handleViewModeChange('list')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              title="列表视图"
            >
              <List size={18} />
            </button>
            <button
              onClick={() => handleViewModeChange('kanban')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'kanban' ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              title="看板视图"
            >
              <LayoutGrid size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* 视图内容 */}
      {viewMode === 'list' ? (
        <TaskList tasks={filteredTasks} onEdit={onEdit} />
      ) : (
        <TaskKanban tasks={filteredTasks} groupBy={groupBy} onEdit={onEdit} onUpdateTask={updateTask} />
      )}
    </div>
  );
}