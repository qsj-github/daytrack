import { useState, useEffect } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { usePageStore } from '../store/usePageStore';
import { X, Trash2, FileText, Link as LinkIcon } from 'lucide-react';
import { Task, Page } from '../types';
import { Link } from 'react-router-dom';

interface TaskFormModalProps {
  task: Task | null;
  onClose: () => void;
}

export function TaskFormModal({ task, onClose }: TaskFormModalProps) {
  const { addTask, updateTask, deleteTask } = useTaskStore();
  const { pages } = usePageStore();

  const [title, setTitle] = useState(task?.title || '');
  const [status, setStatus] = useState<Task['status']>(task?.status || 'todo');
  const [priority, setPriority] = useState<Task['priority']>(task?.priority || 'medium');
  const [dueDate, setDueDate] = useState(task?.dueDate || '');
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setStatus(task.status);
      setPriority(task.priority);
      setDueDate(task.dueDate || '');
    }
  }, [task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (task) {
      await updateTask(task.id, { title, status, priority, dueDate: dueDate || null });
    } else {
      await addTask({ title, status, priority, dueDate: dueDate || null });
    }

    onClose();
  };

  const handleDelete = async () => {
    if (task && deleteConfirm) {
      await deleteTask(task.id);
      onClose();
    } else {
      setDeleteConfirm(true);
    }
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (deleteConfirm) {
      timer = setTimeout(() => setDeleteConfirm(false), 3000);
    }
    return () => clearTimeout(timer);
  }, [deleteConfirm]);

  // 筛选出关联该任务的页面
  const linkedPages: Page[] = task
    ? pages.filter(p => p.taskId === task.id)
    : [];

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
            {task ? '编辑任务' : '新建任务'}
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors text-gray-500 dark:text-gray-400">
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 标题 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
              任务标题 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入任务标题..."
              required
              className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
            />
          </div>

          {/* 优先级 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
              优先级
            </label>
            <div className="flex gap-2">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`flex-1 py-2 px-3 rounded-xl text-sm font-bold transition-all ${
                    priority === p
                      ? p === 'high' ? 'bg-red-500 text-white'
                        : p === 'medium' ? 'bg-yellow-500 text-white'
                        : 'bg-green-500 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                  }`}
                >
                  {p === 'high' ? '🔴 高' : p === 'medium' ? '🟡 中' : '🟢 低'}
                </button>
              ))}
            </div>
          </div>

          {/* 状态 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
              状态
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Task['status'])}
              className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
            >
              <option value="todo">待办</option>
              <option value="in-progress">进行中</option>
              <option value="done">已完成</option>
            </select>
          </div>

          {/* 截止日期 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
              截止日期
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
            />
          </div>

          {/* 关联页面 */}
          {task && linkedPages.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <h4 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
                <FileText size={12} />
                关联页面
              </h4>
              <div className="space-y-1">
                {linkedPages.map(page => (
                  <Link
                    key={page.id}
                    to={`/doc/${page.id}`}
                    onClick={onClose}
                    className="flex items-center gap-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 -mx-2 px-2 py-1.5 rounded-lg transition-colors"
                  >
                    <FileText size={14} className="text-gray-400" />
                    <span className="flex-1 truncate text-gray-700 dark:text-gray-300">{page.title}</span>
                    <span className="text-xs text-gray-400 capitalize">{page.type === 'journal' ? '日志' : '文档'}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          <div className="flex items-center justify-between pt-4">
            {task && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
              >
                <Trash2 size={16} />
                {deleteConfirm ? '确认删除' : '删除'}
              </button>
            )}

            <div className="flex gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 bg-gray-100 dark:bg-gray-800 text-gray-500 font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl transition-all hover:scale-105"
              >
                {task ? '保存' : '创建'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}