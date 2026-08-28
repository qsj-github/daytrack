import { useState, useMemo } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { type Task } from '../types';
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
          <select
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value as Task['status'] | 'all' })}
            className="input-field h-auto !py-2 !px-3 text-body-sm"
            style={{ color: 'var(--color-ink)' }}
          >
            <option value="all">全部状态</option>
            <option value="todo">待办</option>
            <option value="in-progress">进行中</option>
            <option value="done">已完成</option>
          </select>

          <select
            value={filter.priority}
            onChange={(e) => setFilter({ priority: e.target.value as Task['priority'] | 'all' })}
            className="input-field h-auto !py-2 !px-3 text-body-sm"
            style={{ color: 'var(--color-ink)' }}
          >
            <option value="all">所有优先级</option>
            <option value="high">高</option>
            <option value="medium">中</option>
            <option value="low">低</option>
          </select>

          <select
            value={filter.dueDate}
            onChange={(e) => setFilter({ dueDate: e.target.value as 'all' | 'thisWeek' | 'overdue' })}
            className="input-field h-auto !py-2 !px-3 text-body-sm"
            style={{ color: 'var(--color-ink)' }}
          >
            <option value="all">所有时间</option>
            <option value="thisWeek">未来7天</option>
            <option value="overdue">已过期</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'kanban' && (
            <select
              value={groupBy}
              onChange={(e) => handleGroupByChange(e.target.value as GroupBy)}
              className="input-field h-auto !py-2 !px-3 text-body-sm"
              style={{ color: 'var(--color-ink)' }}
            >
              {GROUP_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}

          <div className="flex items-center rounded-md p-0.5" style={{ backgroundColor: 'var(--color-surface)' }}>
            <button
              onClick={() => handleViewModeChange('list')}
              className={`p-1.5 rounded-sm transition-all ${viewMode === 'list' ? '' : ''}`}
              style={{
                backgroundColor: viewMode === 'list' ? 'var(--color-canvas)' : 'transparent',
                color: viewMode === 'list' ? 'var(--color-ink)' : 'var(--color-steel)',
                boxShadow: viewMode === 'list' ? 'var(--shadow-card)' : 'none',
              }}
              title="列表视图"
            >
              <List size={16} />
            </button>
            <button
              onClick={() => handleViewModeChange('kanban')}
              style={{
                backgroundColor: viewMode === 'kanban' ? 'var(--color-canvas)' : 'transparent',
                color: viewMode === 'kanban' ? 'var(--color-ink)' : 'var(--color-steel)',
                boxShadow: viewMode === 'kanban' ? 'var(--shadow-card)' : 'none',
              }}
              className="p-1.5 rounded-sm transition-all"
              title="看板视图"
            >
              <LayoutGrid size={16} />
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