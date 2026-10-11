import { CheckCircle, Circle, Square, Trash2 } from 'lucide-react';
import { useTaskStore } from '../store/useTaskStore';
import { format } from 'date-fns';
import { type Task } from '../types';
import { formatDuration } from '@/utils/format';

interface TaskItemProps {
  task: Task;
  onEdit: (task: Task) => void;
}

export function TaskItem({ task, onEdit }: TaskItemProps) {
  const { updateTask, deleteTask, tags: allTags } = useTaskStore();

  const toggleStatus = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = task.status === 'todo' ? 'in-progress' : task.status === 'in-progress' ? 'done' : 'todo';
    await updateTask(task.id, { status: nextStatus });
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(`确定删除任务 "${task.title}"？`)) {
      await deleteTask(task.id);
    }
  };

  const priorityColors = {
    high: 'bg-red-500',
    medium: 'bg-yellow-500',
    low: 'bg-green-500',
  };

  return (
    <div
      onClick={() => onEdit(task)}
      className="flex items-center gap-3 p-4 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 hover:shadow-md transition-all group cursor-pointer"
    >
      {/* 状态切换 */}
      <button onClick={toggleStatus} className="flex-shrink-0">
        {task.status === 'done' && <CheckCircle size={24} className="text-green-500" />}
        {task.status === 'in-progress' && <Square size={24} className="text-blue-500" />}
        {task.status === 'todo' && <Circle size={24} className="text-gray-300 dark:text-gray-600" />}
      </button>

      {/* 任务标题 + 内容预览 */}
      <div className="flex-1 min-w-0 text-left">
        <div
          className={`font-medium ${
            task.status === 'done'
              ? 'line-through text-gray-400 dark:text-gray-600'
              : 'text-gray-900 dark:text-gray-100'
          }`}
        >
          {task.title}
        </div>
        {task.content && (
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5 truncate">
            {task.content.slice(0, 60)}{task.content.length > 60 ? '...' : ''}
          </p>
        )}
        {(() => {
          // 关联对象计数行：三者皆空不渲染（名称反查/跳转在编辑弹窗内完成）
          const qCount = task.linkedQuestionIds?.length ?? 0;
          const pCount = task.linkedWeaknessPlanIds?.length ?? 0;
          const mCount = task.linkedMaterialIds?.length ?? 0;
          if (qCount + pCount + mCount === 0) return null;
          const parts = [
            qCount > 0 ? `${qCount} 题` : null,
            pCount > 0 ? `${pCount} 计划` : null,
            mCount > 0 ? `${mCount} 资料` : null,
          ].filter(Boolean);
          return (
            <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
              🧩 关联 {parts.join(' · ')}
            </p>
          );
        })()}
      </div>

      {/* 标签列表（新增） */}
      {task.tags.length > 0 && (
        <div className="flex items-center gap-1 flex-shrink-0">
          {task.tags.slice(0, 2).map(tagId => {
            const tag = allTags.find(t => t.id === tagId);
            const colorClass = tag?.color
              ? `bg-${tag.color}-100 text-${tag.color}-700`
              : 'bg-gray-100 text-gray-700';
            return (
              <span
                key={tagId}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${colorClass}`}
                title={tag?.name || '标签'}
              >
                {tag?.name?.slice(0, 2) || '标签'}
              </span>
            );
          })}
          {task.tags.length > 2 && (
            <span className="text-xs text-gray-400">+{task.tags.length - 2}</span>
          )}
        </div>
      )}

      {/* 优先级徽章 */}
      <span className={`w-2 h-2 rounded-full ${priorityColors[task.priority]} flex-shrink-0`} title={`优先级: ${task.priority}`} />

      {/* 截止日期 */}
      <span className="text-xs font-mono text-gray-400 dark:text-gray-500 flex-shrink-0 w-12 text-center" title="截止日期">
        {task.dueDate ? format(new Date(task.dueDate), 'MM-dd') : '—'}
      </span>

      {/* 专注时长 */}
      <span className="text-xs font-mono text-gray-400 dark:text-gray-500 flex-shrink-0 w-16 text-right" title="专注时长">
        {formatDuration(task.totalFocusTime)}
      </span>

      {/* 删除按钮（hover 显示） */}
      <button
        onClick={handleDelete}
        className="opacity-0 group-hover:opacity-100 p-2 text-gray-400 hover:text-red-500 transition-opacity"
        title="删除任务"
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}