import { useState, useEffect } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { usePageStore } from '../store/usePageStore';
import { X, Trash2, FileText, Tag as TagIcon, Plus } from 'lucide-react';
import { Task, Page } from '../types';
import { Link, useNavigate } from 'react-router-dom';

interface TaskFormModalProps {
  task: Task | null;
  onClose: () => void;
}

// 标签颜色预设
const TAG_COLORS = [
  { key: 'blue',   label: '蓝色',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  label: '绿色',   class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    label: '红色',   class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', label: '黄色',   class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', label: '紫色',   class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   label: '粉色',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   label: '灰色',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
] as const;

export function TaskFormModal({ task, onClose }: TaskFormModalProps) {
  const { addTask, updateTask, deleteTask, tags, fetchTags, createTag, addTagToTask, removeTagFromTask } = useTaskStore();
  const { pages, addPage } = usePageStore();
  const navigate = useNavigate();

  const [title, setTitle] = useState(task?.title || '');
  const [status, setStatus] = useState<Task['status']>(task?.status || 'todo');
  const [priority, setPriority] = useState<Task['priority']>(task?.priority || 'medium');
  const [dueDate, setDueDate] = useState(task?.dueDate || '');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(task?.tags || []);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>('blue');

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setStatus(task.status);
      setPriority(task.priority);
      setDueDate(task.dueDate || '');
      setSelectedTagIds(task.tags || []);
    } else {
      setTitle('');
      setStatus('todo');
      setPriority('medium');
      setDueDate('');
      setSelectedTagIds([]);
    }
  }, [task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (task) {
      // 编辑模式：先更新任务基础字段
      await updateTask(task.id, { title, status, priority, dueDate: dueDate || null });

      // 同步标签：新增的标签
      for (const tagId of selectedTagIds) {
        if (!task.tags.includes(tagId)) {
          await addTagToTask(task.id, tagId);
        }
      }
      // 移除取消选中的标签
      for (const tagId of task.tags) {
        if (!selectedTagIds.includes(tagId)) {
          await removeTagFromTask(task.id, tagId);
        }
      }
    } else {
      // 新建模式：创建任务（带上 tags 字段）
      await addTask({ title, status, priority, dueDate: dueDate || null, tags: selectedTagIds });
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
  const linkedPages: Page[] = task ? pages.filter(p => p.taskId === task.id) : [];

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;
    try {
      await createTag(newTagName.trim(), newTagColor);
      setNewTagName('');
    } catch (err) {
      console.error('创建标签失败:', err);
    }
  };

  const handleToggleTag = (tagId: string) => {
    if (selectedTagIds.includes(tagId)) {
      setSelectedTagIds(selectedTagIds.filter(id => id !== tagId));
    } else {
      setSelectedTagIds([...selectedTagIds, tagId]);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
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

          {/* 标签选择 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5 flex items-center gap-2">
              <TagIcon size={14} />
              标签
            </label>
            {/* 现有标签 */}
            <div className="flex flex-wrap gap-2 mb-2">
              {tags.map(tag => {
                const colorOption = TAG_COLORS.find(c => c.key === tag.color) || TAG_COLORS[6];
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleTag(tag.id)}
                    className={`
                      inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all
                      ${isSelected
                        ? 'ring-2 ring-offset-1 ring-blue-400 ' + colorOption.class
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}
                    `}
                  >
                    <TagIcon size={10} />
                    {tag.name}
                  </button>
                );
              })}
            </div>
            {/* 新建标签 */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateTag()}
                placeholder="新建标签"
                className="flex-1 px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <select
                value={newTagColor}
                onChange={(e) => setNewTagColor(e.target.value)}
                className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white dark:bg-gray-800"
              >
                {TAG_COLORS.map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCreateTag}
                className="px-3 py-1.5 text-xs bg-blue-500 text-white rounded-lg hover:bg-blue-600"
              >
                创建
              </button>
            </div>
          </div>

          {/* 关联页面 */}
          {task && (
            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <h4 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
                <FileText size={12} />
                关联页面
              </h4>
              {linkedPages.length > 0 && (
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
              )}
              <button
                type="button"
                onClick={async () => {
                  const id = await addPage({
                    title: '无标题文档',
                    type: 'doc',
                    parentId: null,
                    taskId: task.id,
                    date: null,
                    tags: [],
                  });
                  onClose();
                  navigate(`/doc/${id}`);
                }}
                className="flex items-center gap-1.5 text-xs text-primary-600 hover:text-primary-700 transition-colors"
              >
                <Plus size={12} />
                创建关联文档
              </button>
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
