import { useState, useEffect } from 'react';
import { PageCover } from '../components/PageCover';
import { useTaskStore } from '../store/useTaskStore';
import { TaskFormModal } from '../components/TaskFormModal';
import { TaskBoard } from '../components/TaskBoard';
import { Task } from '../types';
import { TaskFilter } from '../components/TaskFilter';

export function TasksPage() {
  const { fetchTasks, fetchTags } = useTaskStore();
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  useEffect(() => {
    fetchTasks();
    fetchTags();
  }, [fetchTasks, fetchTags]);

  return (
    <div className="max-w-6xl mx-auto p-8 space-y-6">
      <PageCover pageKey="tasks" title="任务数据库" subtitle="看板管理 · 标签筛选 · 进度追踪" />

      <div className="flex items-center justify-end">
        <button
          onClick={() => { setEditingTask(null); setShowModal(true); }}
          className="btn-primary"
        >
          + 新建任务
        </button>
      </div>

      <TaskFilter />

      <TaskBoard onEdit={(task) => {
        setEditingTask(task);
        setShowModal(true);
      }} />

      {/* 模态框 */}
      {showModal && (
        <TaskFormModal
          task={editingTask}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}