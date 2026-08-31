import { create } from 'zustand';
import { db } from '../lib/db';
import { type StudyMaterial, type MaterialStatus, type MaterialDifficulty, type LearningPath } from '../types';
import toast from 'react-hot-toast';
import { safeId } from '../utils/uuid';

interface MaterialState {
  materials: StudyMaterial[];
  learningPaths: LearningPath[];
  isLoading: boolean;
  filterTags: string[];
  filterDifficulty: MaterialDifficulty | null;
  filterStatus: MaterialStatus | null;
  activePathId: string | null;

  fetchMaterials: () => Promise<void>;
  addMaterial: (data: Omit<StudyMaterial, 'id' | 'status' | 'summary' | 'mermaidCode' | 'aiNoteId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateMaterial: (id: string, updates: Partial<StudyMaterial>) => Promise<void>;
  deleteMaterial: (id: string) => Promise<void>;

  fetchLearningPaths: () => Promise<void>;
  addLearningPath: (data: Omit<LearningPath, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateLearningPath: (id: string, updates: Partial<LearningPath>) => Promise<void>;
  deleteLearningPath: (id: string) => Promise<void>;

  setFilterTags: (tags: string[]) => void;
  setFilterDifficulty: (d: MaterialDifficulty | null) => void;
  setFilterStatus: (s: MaterialStatus | null) => void;
  setActivePathId: (id: string | null) => void;
  getFilteredMaterials: () => StudyMaterial[];
  getPathMaterials: (pathId: string) => StudyMaterial[];
  getPathProgress: (pathId: string) => number;

  // 关联方法
  linkToQuestion: (materialId: string, questionId: string) => Promise<void>;
  unlinkQuestion: (materialId: string, questionId: string) => Promise<void>;
  getMaterialsByQuestion: (questionId: string) => StudyMaterial[];
  getMaterialsByNode: (nodeId: string) => StudyMaterial[];
}

export const useMaterialStore = create<MaterialState>((set, get) => ({
  materials: [],
  learningPaths: [],
  isLoading: false,
  filterTags: [],
  filterDifficulty: null,
  filterStatus: null,
  activePathId: null,

  fetchMaterials: async () => {
    set({ isLoading: true });
    try {
      const materials = await db.materials.orderBy('createdAt').reverse().toArray();
      set({ materials });
    } catch (err) {
      toast.error('加载资料失败');
    } finally {
      set({ isLoading: false });
    }
  },

  addMaterial: async (data) => {
    const now = Date.now();
    const id = safeId();
    const material: StudyMaterial = {
      ...data,
      id,
      status: 'not-started',
      summary: '',
      mermaidCode: '',
      aiNoteId: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.materials.add(material);
    await get().fetchMaterials();
    return id;
  },

  updateMaterial: async (id, updates) => {
    await db.materials.update(id, { ...updates, updatedAt: Date.now() });
    await get().fetchMaterials();
  },

  deleteMaterial: async (id) => {
    await db.materials.delete(id);
    await get().fetchMaterials();
    toast.success('资料已删除');
  },

  fetchLearningPaths: async () => {
    try {
      const paths = await db.learningPaths.orderBy('createdAt').reverse().toArray();
      set({ learningPaths: paths });
    } catch (err) {
      toast.error('加载学习路径失败');
    }
  },

  addLearningPath: async (data) => {
    const now = Date.now();
    const id = safeId();
    const path: LearningPath = { ...data, id, createdAt: now, updatedAt: now };
    await db.learningPaths.add(path);
    await get().fetchLearningPaths();
    return id;
  },

  updateLearningPath: async (id, updates) => {
    await db.learningPaths.update(id, { ...updates, updatedAt: Date.now() });
    await get().fetchLearningPaths();
  },

  deleteLearningPath: async (id) => {
    await db.learningPaths.delete(id);
    // Remove path association from materials
    const materials = await db.materials.where('learningPathId').equals(id).toArray();
    for (const m of materials) {
      await db.materials.update(m.id, { learningPathId: null });
    }
    await get().fetchLearningPaths();
    await get().fetchMaterials();
    toast.success('学习路径已删除');
  },

  setFilterTags: (tags) => set({ filterTags: tags }),
  setFilterDifficulty: (d) => set({ filterDifficulty: d }),
  setFilterStatus: (s) => set({ filterStatus: s }),
  setActivePathId: (id) => set({ activePathId: id }),

  getFilteredMaterials: () => {
    const { materials, filterTags, filterDifficulty, filterStatus, activePathId } = get();
    return materials.filter((m) => {
      if (activePathId && m.learningPathId !== activePathId) return false;
      if (filterStatus && m.status !== filterStatus) return false;
      if (filterDifficulty && m.difficulty !== filterDifficulty) return false;
      if (filterTags.length > 0 && !filterTags.some((t) => m.tags.includes(t))) return false;
      return true;
    });
  },

  getPathMaterials: (pathId) => {
    return get().materials
      .filter(m => m.learningPathId === pathId)
      .sort((a, b) => a.order - b.order);
  },

  getPathProgress: (pathId) => {
    const pathMaterials = get().materials.filter(m => m.learningPathId === pathId);
    if (pathMaterials.length === 0) return 0;
    const completed = pathMaterials.filter(m => m.status === 'completed').length;
    return Math.round((completed / pathMaterials.length) * 100);
  },

  linkToQuestion: async (materialId, questionId) => {
    // 事务保证 get 与 update 的原子性，防止并发读写丢失更新
    await db.transaction('rw', db.materials, async () => {
      const material = await db.materials.get(materialId);
      if (!material) return;
      const ids = material.linkedQuestionIds || [];
      if (ids.includes(questionId)) return;
      const newIds = [...ids, questionId];
      await db.materials.update(materialId, { linkedQuestionIds: newIds, updatedAt: Date.now() });
    });
    await get().fetchMaterials();
  },

  unlinkQuestion: async (materialId, questionId) => {
    // 事务保证 get 与 update 的原子性，防止并发读写丢失更新
    await db.transaction('rw', db.materials, async () => {
      const material = await db.materials.get(materialId);
      if (!material) return;
      const newIds = (material.linkedQuestionIds || []).filter(id => id !== questionId);
      await db.materials.update(materialId, { linkedQuestionIds: newIds, updatedAt: Date.now() });
    });
    await get().fetchMaterials();
  },

  getMaterialsByQuestion: (questionId) => {
    return get().materials.filter(m => m.linkedQuestionIds?.includes(questionId));
  },

  getMaterialsByNode: (nodeId) => {
    return get().materials.filter(m => m.nodeIds?.includes(nodeId));
  },
}));
