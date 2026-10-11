import { useState, useEffect } from 'react';
import { useTaskStore } from '../store/useTaskStore';
import { usePageStore } from '../store/usePageStore';
import { X, Trash2, FileText, Tag as TagIcon, Plus } from 'lucide-react';
import { type Task, type Page } from '../types';
import { Link, useNavigate } from 'react-router-dom';
import { QuestionLinker } from './QuestionLinker';
import { WeaknessLinker } from './WeaknessLinker';
import { MaterialLinker } from './MaterialLinker';

interface TaskFormModalProps {
  task: Task | null;
  onClose: () => void;
}

// 标签颜色预设
const TAG_COLORS = [
  { key: 'blue',   label: '蓝色',   bg: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' },
  { key: 'green',  label: '绿色',   bg: 'var(--card-tint-mint)', color: 'var(--color-success)' },
  { key: 'red',    label: '红色',   bg: 'var(--card-tint-rose)', color: 'var(--color-error)' },
  { key: 'yellow', label: '黄色',   bg: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' },
  { key: 'purple', label: '紫色',   bg: 'var(--card-tint-lavender)', color: 'var(--color-brand-purple-800)' },
  { key: 'pink',   label: '粉色',   bg: 'var(--card-tint-rose)', color: 'var(--color-brand-pink-deep)' },
  { key: 'gray',   label: '灰色',   bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' },
] as const;

export function TaskFormModal({ task, onClose }: TaskFormModalProps) {
  const { addTask, updateTask, deleteTask, tags, fetchTags, createTag, addTagToTask, removeTagFromTask } = useTaskStore();
  const { pages, addPage } = usePageStore();
  const navigate = useNavigate();

  const [title, setTitle] = useState(task?.title || '');
  const [content, setContent] = useState(task?.content || '');
  const [status, setStatus] = useState<Task['status']>(task?.status || 'todo');
  const [priority, setPriority] = useState<Task['priority']>(task?.priority || 'medium');
  const [dueDate, setDueDate] = useState(task?.dueDate || '');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(task?.tags || []);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>('blue');
  const [linkedQuestionIds, setLinkedQuestionIds] = useState<string[]>(task?.linkedQuestionIds || []);
  const [linkedWeaknessPlanIds, setLinkedWeaknessPlanIds] = useState<string[]>(task?.linkedWeaknessPlanIds || []);
  const [linkedMaterialIds, setLinkedMaterialIds] = useState<string[]>(task?.linkedMaterialIds || []);

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setContent(task.content || '');
      setStatus(task.status);
      setPriority(task.priority);
      setDueDate(task.dueDate || '');
      setSelectedTagIds(task.tags || []);
      setLinkedQuestionIds(task.linkedQuestionIds || []);
      setLinkedWeaknessPlanIds(task.linkedWeaknessPlanIds || []);
      setLinkedMaterialIds(task.linkedMaterialIds || []);
    } else {
      setTitle('');
      setContent('');
      setStatus('todo');
      setPriority('medium');
      setDueDate('');
      setSelectedTagIds([]);
      setLinkedQuestionIds([]);
      setLinkedWeaknessPlanIds([]);
      setLinkedMaterialIds([]);
    }
  }, [task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (task) {
      // 编辑模式：先更新任务基础字段
      await updateTask(task.id, { title, content: content || undefined, status, priority, dueDate: dueDate || null });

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

      // 同步关联题目
      for (const qId of linkedQuestionIds) {
        if (!task.linkedQuestionIds?.includes(qId)) {
          await useTaskStore.getState().linkToQuestion(task.id, qId);
        }
      }
      for (const qId of task.linkedQuestionIds || []) {
        if (!linkedQuestionIds.includes(qId)) {
          await useTaskStore.getState().unlinkQuestion(task.id, qId);
        }
      }

      // 同步关联补弱计划
      for (const pId of linkedWeaknessPlanIds) {
        if (!task.linkedWeaknessPlanIds?.includes(pId)) {
          await useTaskStore.getState().linkToWeaknessPlan(task.id, pId);
        }
      }
      for (const pId of task.linkedWeaknessPlanIds || []) {
        if (!linkedWeaknessPlanIds.includes(pId)) {
          await useTaskStore.getState().unlinkWeaknessPlan(task.id, pId);
        }
      }

      // 同步关联资料
      for (const mId of linkedMaterialIds) {
        if (!task.linkedMaterialIds?.includes(mId)) {
          await useTaskStore.getState().linkToMaterial(task.id, mId);
        }
      }
      for (const mId of task.linkedMaterialIds || []) {
        if (!linkedMaterialIds.includes(mId)) {
          await useTaskStore.getState().unlinkMaterial(task.id, mId);
        }
      }
    } else {
      // 新建模式：创建任务（带上 tags 字段）
      await addTask({ title, content: content || undefined, status, priority, dueDate: dueDate || null, tags: selectedTagIds, linkedQuestionIds, linkedWeaknessPlanIds, linkedMaterialIds });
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
      <div className="card-base w-full max-w-md !p-6 space-y-4 shadow-modal max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-h5" style={{ color: 'var(--color-ink)' }}>
            {task ? '编辑任务' : '新建任务'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              任务标题 <span style={{ color: 'var(--color-error)' }}>*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入任务标题..."
              required
              className="input-field w-full"
            />
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              笔记内容
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="记录笔记、想法、要点..."
              rows={4}
              className="input-field w-full resize-y"
              style={{ minHeight: '80px' }}
            />
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              优先级
            </label>
            <div className="flex gap-2">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className="flex-1 py-2 px-3 rounded-md text-caption-bold transition-all"
                  style={{
                    backgroundColor: priority === p
                      ? p === 'high' ? 'var(--color-error)'
                        : p === 'medium' ? 'var(--color-warning)'
                        : 'var(--color-success)'
                      : 'var(--color-surface)',
                    color: priority === p ? 'var(--color-on-dark)' : 'var(--color-steel)',
                  }}
                >
                  {p === 'high' ? '高' : p === 'medium' ? '中' : '低'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              状态
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Task['status'])}
              className="input-field w-full"
            >
              <option value="todo">待办</option>
              <option value="in-progress">进行中</option>
              <option value="done">已完成</option>
            </select>
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              截止日期
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="input-field w-full"
            />
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5 flex items-center gap-1.5" style={{ color: 'var(--color-slate)' }}>
              <TagIcon size={14} />
              标签
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map(tag => {
                const colorOption = TAG_COLORS.find(c => c.key === tag.color) || TAG_COLORS[6];
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleTag(tag.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-caption-bold transition-all"
                    style={{
                      backgroundColor: colorOption.bg,
                      color: colorOption.color,
                      opacity: isSelected ? 1 : 0.6,
                      boxShadow: isSelected ? '0 0 0 2px var(--color-primary)' : 'none',
                    }}
                  >
                    <TagIcon size={10} />
                    {tag.name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateTag()}
                placeholder="新建标签"
                className="flex-1 px-3 py-1.5 rounded-sm text-caption focus:outline-none"
                style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
              />
              <select
                value={newTagColor}
                onChange={(e) => setNewTagColor(e.target.value)}
                className="px-2 py-1.5 rounded-sm text-caption"
                style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
              >
                {TAG_COLORS.map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCreateTag}
                className="btn-primary !px-3 !py-1.5"
              >
                创建
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <QuestionLinker
              linkedIds={linkedQuestionIds}
              onLink={(id) => setLinkedQuestionIds([...linkedQuestionIds, id])}
              onUnlink={(id) => setLinkedQuestionIds(linkedQuestionIds.filter(q => q !== id))}
            />
          </div>

          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <WeaknessLinker
              linkedIds={linkedWeaknessPlanIds}
              onLink={(id) => setLinkedWeaknessPlanIds([...linkedWeaknessPlanIds, id])}
              onUnlink={(id) => setLinkedWeaknessPlanIds(linkedWeaknessPlanIds.filter(p => p !== id))}
            />
          </div>

          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <MaterialLinker
              linkedIds={linkedMaterialIds}
              onLink={(id) => setLinkedMaterialIds([...linkedMaterialIds, id])}
              onUnlink={(id) => setLinkedMaterialIds(linkedMaterialIds.filter(m => m !== id))}
            />
          </div>

          {task && (
            <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <h4 className="text-micro-upper flex items-center gap-1.5" style={{ color: 'var(--color-steel)' }}>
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
                      className="flex items-center gap-2 text-body-sm -mx-2 px-2 py-1.5 rounded-sm transition-colors"
                      style={{ color: 'var(--color-charcoal)' }}
                    >
                      <FileText size={14} style={{ color: 'var(--color-stone)' }} />
                      <span className="flex-1 truncate">{page.title}</span>
                      <span className="text-caption" style={{ color: 'var(--color-steel)' }}>文档</span>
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
                className="flex items-center gap-1.5 text-caption"
                style={{ color: 'var(--color-primary)' }}
              >
                <Plus size={12} />
                创建关联文档
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-4">
            {task && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors text-caption-bold"
                style={{ color: 'var(--color-error)' }}
              >
                <Trash2 size={14} />
                {deleteConfirm ? '确认删除' : '删除'}
              </button>
            )}

            <div className="flex gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary"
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
