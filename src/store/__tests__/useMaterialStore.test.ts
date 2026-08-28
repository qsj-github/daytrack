import { describe, it, expect, beforeEach } from 'vitest';
import { useMaterialStore } from '../useMaterialStore';
import { db } from '@/lib/db';

describe('useMaterialStore', () => {
  beforeEach(async () => {
    useMaterialStore.setState({
      materials: [],
      learningPaths: [],
      isLoading: false,
      filterTags: [],
      filterDifficulty: null,
      filterStatus: null,
      activePathId: null,
    });
    await db.materials.clear();
  });

  describe('getMaterialsByNode', () => {
    it('按 nodeId 查询返回关联资料', async () => {
      const now = Date.now();
      await db.materials.add({
        id: 'm1', title: '栈的思维导图', type: 'article', url: 'https://example.com',
        tags: [], difficulty: 'beginner', status: 'not-started',
        learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
        nodeIds: ['ds-3.1-stack-concept'],
        createdAt: now, updatedAt: now,
      });

      await useMaterialStore.getState().fetchMaterials();

      const result = useMaterialStore.getState().getMaterialsByNode('ds-3.1-stack-concept');
      expect(result.length).toBe(1);
      expect(result[0]!.id).toBe('m1');
    });

    it('无关联返回空数组', () => {
      const result = useMaterialStore.getState().getMaterialsByNode('ds-9.9-nonexistent');
      expect(result).toEqual([]);
    });

    it('多 nodeId 资料被正确查询', async () => {
      const now = Date.now();
      await db.materials.add({
        id: 'm2', title: '排序算法总结', type: 'pdf', url: null,
        tags: [], difficulty: 'advanced', status: 'in-progress',
        learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
        nodeIds: ['ds-8.1-sort-concept', 'ds-8.2-quick-sort', 'ds-8.3-merge-sort'],
        createdAt: now, updatedAt: now,
      });

      await useMaterialStore.getState().fetchMaterials();

      expect(useMaterialStore.getState().getMaterialsByNode('ds-8.1-sort-concept').length).toBe(1);
      expect(useMaterialStore.getState().getMaterialsByNode('ds-8.2-quick-sort').length).toBe(1);
      expect(useMaterialStore.getState().getMaterialsByNode('ds-8.3-merge-sort').length).toBe(1);
    });

    it('nodeIds 为 undefined 的旧资料不报错', async () => {
      const now = Date.now();
      await db.materials.add({
        id: 'm-old', title: '旧资料', type: 'article', url: 'https://example.com',
        tags: [], difficulty: 'beginner', status: 'not-started',
        learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
        createdAt: now, updatedAt: now,
      });

      await useMaterialStore.getState().fetchMaterials();

      const result = useMaterialStore.getState().getMaterialsByNode('ds-1.1-concept');
      expect(result).toEqual([]);
    });
  });
});
