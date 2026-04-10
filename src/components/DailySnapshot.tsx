import { useActivityStore } from '../store/useActivityStore';
import { useTaskStore } from '../store/useTaskStore';
import { CATEGORIES } from '../types';
import { Clock, Activity, CheckSquare, Circle, Square } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

interface DailySnapshotProps {
  date: string;
}

export function DailySnapshot({ date }: DailySnapshotProps) {
  const { stats, activities } = useActivityStore();
  const { tasks } = useTaskStore();

  // 当天任务：截止日期 = 当天 或 正在进行中
  const todayTasks = useMemo(() => {
    return tasks.filter(t => {
      if (t.dueDate === date) return true;
      if (t.status === 'in-progress') return true;
      return false;
    });
  }, [tasks, date]);

  // 计算分类占比
  const categoriesData = Object.entries(CATEGORIES)
    .map(([key, cat]) => ({
      ...cat,
      duration: stats.categoryBreakdown[key as keyof typeof stats.categoryBreakdown],
      percentage: stats.totalMinutes > 0
        ? (stats.categoryBreakdown[key as keyof typeof stats.categoryBreakdown] / stats.totalMinutes) * 100
        : 0,
    }))
    .filter(c => c.duration > 0);

  // 转换时长格式
  const formatDuration = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const statusIcon = (status: string) => {
    if (status === 'done') return <CheckSquare size={14} className="text-green-500" />;
    if (status === 'in-progress') return <Square size={14} className="text-blue-500" />;
    return <Circle size={14} className="text-gray-300 dark:text-gray-600" />;
  };

  return (
    <div className="p-6 bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 space-y-4">
      <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
        快照
      </h3>

      {/* 总计信息 */}
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-primary-500" />
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
            专注 {formatDuration(stats.totalMinutes)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-blue-500" />
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
            活动 {activities.length} 条
          </span>
        </div>
      </div>

      {/* 分类分布 */}
      {categoriesData.length > 0 && (
        <div className="space-y-2">
          {categoriesData.map(cat => (
            <div key={cat.type} className="flex items-center gap-3 text-sm">
              <cat.icon size={14} className={cat.color.split(' ')[0]} />
              <span className="font-medium text-gray-600 dark:text-gray-400 flex-1">{cat.label}</span>
              <span className="font-mono text-gray-500 dark:text-gray-500">{cat.duration} min ({cat.percentage.toFixed(0)}%)</span>
            </div>
          ))}
        </div>
      )}

      {/* 当天任务 */}
      {todayTasks.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
          <h4 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
            今日任务
          </h4>
          {todayTasks.map(t => (
            <Link
              key={t.id}
              to="/tasks"
              className="flex items-center gap-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 -mx-2 px-2 py-1 rounded-lg transition-colors"
            >
              {statusIcon(t.status)}
              <span className={`flex-1 truncate ${t.status === 'done' ? 'line-through text-gray-400' : 'text-gray-700 dark:text-gray-300'}`}>
                {t.title}
              </span>
              {t.dueDate === date && (
                <span className="text-xs text-primary-500 font-medium">截止</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
