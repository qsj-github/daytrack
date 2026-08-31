import { create } from 'zustand';
import { db } from '../lib/db';
import { withDbError } from '../utils/dbErrorToast';
import { safeId } from '../utils/uuid';
import { type Task, type TaskTag } from '../types';

interface TaskStore {
  tasks: Task[];
  tags: TaskTag[];                    // ← 新增：可用标签列表
  filter: {
    status: 'all' | 'todo' | 'in-progress' | 'done';
    priority: 'all' | 'low' | 'medium' | 'high';
    tags: string[];                   // ← 新增：多选标签筛选
    dueDate: 'all' | 'thisWeek' | 'overdue';
  };

  // CRUD
  fetchTasks: () => Promise<void>;
  addTask: (task: Omit<Task, 'id' | 'totalFocusTime' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;

  // 番茄联动
  addFocusTime: (taskId: string, seconds: number) => Promise<void>;

  // 筛选
  setFilter: (filter: Partial<TaskStore['filter']>) => void;

  // ← 新增：标签管理
  fetchTags: () => Promise<void>;
  createTag: (name: string, color: string) => Promise<void>;
  deleteTag: (id: string) => Promise<void>;
  addTagToTask: (taskId: string, tagId: string) => Promise<void>;
  removeTagFromTask: (taskId: string, tagId: string) => Promise<void>;

  // 关联方法
  linkToQuestion: (taskId: string, questionId: string) => Promise<void>;
  unlinkQuestion: (taskId: string, questionId: string) => Promise<void>;
  linkToWeaknessPlan: (taskId: string, planId: string) => Promise<void>;
  unlinkWeaknessPlan: (taskId: string, planId: string) => Promise<void>;
  linkToMaterial: (taskId: string, materialId: string) => Promise<void>;
  unlinkMaterial: (taskId: string, materialId: string) => Promise<void>;
}

export const useTaskStore = create<TaskStore>((set, _get) => ({
  tasks: [],
  tags: [],
  filter: {
    status: 'all',
    priority: 'all',
    tags: [],
    dueDate: 'all',
  },

  fetchTasks: withDbError(async () => {
    const tasks = await db.tasks.orderBy('createdAt').reverse().toArray();
    set({ tasks });
  }),

  addTask: withDbError(async (task: Omit<Task, 'id' | 'totalFocusTime' | 'createdAt' | 'updatedAt'>) => {
    const id = safeId();
    await db.tasks.add({
      ...task,
      id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      totalFocusTime: 0,
    });
    set(state => ({ tasks: [{ ...task, id, createdAt: Date.now(), updatedAt: Date.now(), totalFocusTime: 0 }, ...state.tasks] }));
    return id;
  }),

  updateTask: withDbError(async (id: string, patch: Partial<Task>) => {
    await db.tasks.update(id, { ...patch, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t),
    }));
  }),

  deleteTask: withDbError(async (id: string) => {
    await db.tasks.delete(id);
    set(state => ({ tasks: state.tasks.filter(t => t.id !== id) }));
  }),

  addFocusTime: withDbError(async (taskId: string, seconds: number) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    await db.tasks.update(taskId, {
      totalFocusTime: task.totalFocusTime + seconds,
      updatedAt: Date.now(),
    });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, totalFocusTime: t.totalFocusTime + seconds, updatedAt: Date.now() } : t),
    }));
  }),

  setFilter: (filter) => set(state => ({ filter: { ...state.filter, ...filter } })),

  fetchTags: withDbError(async () => {
    const tags = await db.tags.toArray();
    set({ tags });
  }),

  createTag: withDbError(async (name: string, color: string) => {
    const id = safeId();
    await db.tags.add({
      id,
      name,
      color,
      createdAt: Date.now(),
    });
    set(state => ({ tags: [...state.tags, { id, name, color, createdAt: Date.now() }] }));
  }),

  deleteTag: withDbError(async (id: string) => {
    await db.tags.delete(id);
    set(state => ({ tags: state.tags.filter(t => t.id !== id) }));
  }),

  addTagToTask: withDbError(async (taskId: string, tagId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;

    // 去重插入
    if (!task.tags.includes(tagId)) {
      const newTags = [...task.tags, tagId];
      await db.tasks.update(taskId, { tags: newTags, updatedAt: Date.now() });
      set(state => ({
        tasks: state.tasks.map(t => t.id === taskId ? { ...t, tags: newTags, updatedAt: Date.now() } : t),
      }));
    }
  }),

  removeTagFromTask: withDbError(async (taskId: string, tagId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;

    const newTags = task.tags.filter(id => id !== tagId);
    await db.tasks.update(taskId, { tags: newTags, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, tags: newTags, updatedAt: Date.now() } : t),
    }));
  }),

  linkToQuestion: withDbError(async (taskId: string, questionId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const ids = task.linkedQuestionIds || [];
    if (ids.includes(questionId)) return;
    const newIds = [...ids, questionId];
    await db.tasks.update(taskId, { linkedQuestionIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedQuestionIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),

  unlinkQuestion: withDbError(async (taskId: string, questionId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const newIds = (task.linkedQuestionIds || []).filter(id => id !== questionId);
    await db.tasks.update(taskId, { linkedQuestionIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedQuestionIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),

  linkToWeaknessPlan: withDbError(async (taskId: string, planId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const ids = task.linkedWeaknessPlanIds || [];
    if (ids.includes(planId)) return;
    const newIds = [...ids, planId];
    await db.tasks.update(taskId, { linkedWeaknessPlanIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedWeaknessPlanIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),

  unlinkWeaknessPlan: withDbError(async (taskId: string, planId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const newIds = (task.linkedWeaknessPlanIds || []).filter(id => id !== planId);
    await db.tasks.update(taskId, { linkedWeaknessPlanIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedWeaknessPlanIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),

  linkToMaterial: withDbError(async (taskId: string, materialId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const ids = task.linkedMaterialIds || [];
    if (ids.includes(materialId)) return;
    const newIds = [...ids, materialId];
    await db.tasks.update(taskId, { linkedMaterialIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedMaterialIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),

  unlinkMaterial: withDbError(async (taskId: string, materialId: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const newIds = (task.linkedMaterialIds || []).filter(id => id !== materialId);
    await db.tasks.update(taskId, { linkedMaterialIds: newIds, updatedAt: Date.now() });
    set(state => ({
      tasks: state.tasks.map(t => t.id === taskId ? { ...t, linkedMaterialIds: newIds, updatedAt: Date.now() } : t),
    }));
  }),
}));