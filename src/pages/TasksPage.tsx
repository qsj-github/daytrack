import { useState, useEffect } from 'react';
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
    <div className="max-w-6xl mx-auto p-10">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">✅ 任务数据库</h1>
        <button
          onClick={() => { setEditingTask(null); setShowModal(true); }}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold transition-all hover:scale-105"
        >
          + 新建任务
        </button>
      </div>

      {/* 新增：标签筛选器 */}
      <TaskFilter />

      {/* 任务看板 */}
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