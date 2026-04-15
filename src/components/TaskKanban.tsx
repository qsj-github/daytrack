import { useMemo, useState } from 'react';
import { DragOverlay, DndContext, closestCorners, PointerSensor, useSensor, useSensors, DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Task } from '../types';
import { format, isToday, isThisWeek, isPast, parseISO } from 'date-fns';
import { GripVertical } from 'lucide-react';

type GroupBy = 'status' | 'priority' | 'dueDate';

interface TaskKanbanProps {
  tasks: Task[];
  groupBy: GroupBy;
  onEdit: (task: Task) => void;
  onUpdateTask: (id: string, patch: Partial<Task>) => void;
}

// 分组配置
const STATUS_GROUPS = [
  { key: 'todo', label: '待办', color: 'bg-gray-100 dark:bg-gray-800' },
  { key: 'in-progress', label: '进行中', color: 'bg-blue-50 dark:bg-blue-900/20' },
  { key: 'done', label: '已完成', color: 'bg-green-50 dark:bg-green-900/20' },
];

const PRIORITY_GROUPS = [
  { key: 'high', label: '🔴 高优先级', color: 'bg-red-50 dark:bg-red-900/20' },
  { key: 'medium', label: '🟡 中优先级', color: 'bg-yellow-50 dark:bg-yellow-900/20' },
  { key: 'low', label: '🟢 低优先级', color: 'bg-green-50 dark:bg-green-900/20' },
];

const DUE_DATE_GROUPS = [
  { key: 'overdue', label: '已过期', color: 'bg-red-50 dark:bg-red-900/20' },
  { key: 'today', label: '今天', color: 'bg-orange-50 dark:bg-orange-900/20' },
  { key: 'thisWeek', label: '本周', color: 'bg-blue-50 dark:bg-blue-900/20' },
  { key: 'noDueDate', label: '无截止日期', color: 'bg-gray-50 dark:bg-gray-800' },
];

// 获取任务的分组键
function getGroupKey(task: Task, groupBy: GroupBy): string {
  if (groupBy === 'status') return task.status;
  if (groupBy === 'priority') return task.priority;

  // dueDate 分组
  if (!task.dueDate) return 'noDueDate';
  const dueDate = parseISO(task.dueDate);
  if (isPast(dueDate) && !isToday(dueDate)) return 'overdue';
  if (isToday(dueDate)) return 'today';
  if (isThisWeek(dueDate)) return 'thisWeek';
  return 'noDueDate';
}

// 可排序的任务卡片
function SortableTaskCard({ task, onEdit }: { task: Task; onEdit: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const priorityColors = {
    high: 'border-l-red-500',
    medium: 'border-l-yellow-500',
    low: 'border-l-green-500',
  };

  const formatDuration = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 border-l-4 ${priorityColors[task.priority]} p-3 shadow-sm hover:shadow-md transition-all cursor-pointer group`}
      onClick={() => onEdit(task)}
    >
      <div className="flex items-start gap-2">
        <button
          {...attributes}
          {...listeners}
          className="mt-1 p-1 text-gray-300 hover:text-gray-500 cursor-grab active:cursor-grabbing"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical size={14} />
        </button>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-medium truncate ${task.status === 'done' ? 'line-through text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>
            {task.title}
          </p>
          <div className="flex items-center gap-2 mt-1.5 text-xs text-gray-400">
            {task.dueDate && (
              <span className={isPast(parseISO(task.dueDate)) && !isToday(parseISO(task.dueDate)) && task.status !== 'done' ? 'text-red-500' : ''}>
                {format(parseISO(task.dueDate), 'MM-dd')}
              </span>
            )}
            {task.totalFocusTime > 0 && (
              <span>{formatDuration(task.totalFocusTime)}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 看板列
function KanbanColumn({ title, color, tasks, onEdit }: { title: string; color: string; tasks: Task[]; onEdit: (task: Task) => void }) {
  return (
    <div className={`flex-shrink-0 w-72 ${color} rounded-2xl p-3`}>
      <div className="flex items-center justify-between mb-3 px-1">
        <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">{title}</h3>
        <span className="text-xs font-mono text-gray-400 bg-white dark:bg-gray-800 px-2 py-0.5 rounded-full">
          {tasks.length}
        </span>
      </div>
      <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2 min-h-[200px]">
          {tasks.map(task => (
            <SortableTaskCard key={task.id} task={task} onEdit={onEdit} />
          ))}
          {tasks.length === 0 && (
            <div className="text-center text-gray-400 dark:text-gray-600 text-sm py-8">
              暂无任务
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}

export function TaskKanban({ tasks, groupBy, onEdit, onUpdateTask }: TaskKanbanProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // 获取分组配置
  const groups = useMemo(() => {
    if (groupBy === 'status') return STATUS_GROUPS;
    if (groupBy === 'priority') return PRIORITY_GROUPS;
    return DUE_DATE_GROUPS;
  }, [groupBy]);

  // 按分组归类任务
  const groupedTasks = useMemo(() => {
    const result: Record<string, Task[]> = {};
    groups.forEach(g => { result[g.key] = []; });
    tasks.forEach(task => {
      const key = getGroupKey(task, groupBy);
      if (result[key]) {
        result[key].push(task);
      }
    });
    return result;
  }, [tasks, groups, groupBy]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    // only status and priority groupings support auto-update
    if (groupBy !== 'status' && groupBy !== 'priority') return;

    const activeTaskId = active.id as string;
    const activeTask = tasks.find(t => t.id === activeTaskId);
    if (!activeTask) return;

    // over.id is the target task's id (sortable item)
    const overTask = tasks.find(t => t.id === over.id);
    if (!overTask) return;

    // get group keys for both tasks
    const activeGroupKey = getGroupKey(activeTask, groupBy);
    const targetGroupKey = getGroupKey(overTask, groupBy);

    // same group, no update needed
    if (activeGroupKey === targetGroupKey) return;

    // build patch based on groupBy type
    const patch: Partial<Task> = {};
    if (groupBy === 'status') {
      patch.status = targetGroupKey as Task['status'];
    } else if (groupBy === 'priority') {
      patch.priority = targetGroupKey as Task['priority'];
    }

    // update task
    onUpdateTask(activeTaskId, patch);
  };

  const activeTask = activeId ? tasks.find(t => t.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 overflow-x-auto pb-4">
        {groups.map(group => (
          <KanbanColumn
            key={group.key}
            title={group.label}
            color={group.color}
            tasks={groupedTasks[group.key] || []}
            onEdit={onEdit}
          />
        ))}
      </div>

      <DragOverlay>
        {activeTask && (
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3 shadow-xl">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{activeTask.title}</p>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}