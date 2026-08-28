import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MaterialFormModal } from '../MaterialFormModal';
import { useMaterialStore } from '@/store/useMaterialStore';

vi.mock('@/store/useTaskStore', () => ({
  useTaskStore: () => ({
    tags: [],
    fetchTags: vi.fn(),
    createTag: vi.fn(),
  }),
}));

describe('MaterialFormModal 关联知识点选择器', () => {
  beforeEach(() => {
    useMaterialStore.setState({
      materials: [],
      addMaterial: vi.fn().mockResolvedValue('m1'),
      updateMaterial: vi.fn().mockResolvedValue(undefined),
      deleteMaterial: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('新增资料时显示关联知识点选择器（默认未选）', () => {
    render(
      <MaterialFormModal material={null} learningPathId={null} onClose={vi.fn()} />,
    );

    expect(screen.getByText('关联知识点')).toBeInTheDocument();
  });

  it('选择知识点后保存时写入 nodeIds', async () => {
    const { addMaterial } = useMaterialStore.getState();
    const onClose = vi.fn();

    render(
      <MaterialFormModal material={null} learningPathId={null} onClose={onClose} />,
    );

    fireEvent.change(screen.getByPlaceholderText('资料标题'), { target: { value: '测试资料' } });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/article'), { target: { value: 'https://test.com' } });

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThan(0);
    fireEvent.click(checkboxes[0]!);

    fireEvent.click(screen.getByText('添加'));

    await waitFor(() => {
      expect(addMaterial).toHaveBeenCalled();
      const callArg = vi.mocked(addMaterial).mock.calls[0]![0];
      expect(callArg.nodeIds).toBeDefined();
      expect(callArg.nodeIds!.length).toBe(1);
    });
  });

  it('编辑已有资料时回显已选 nodeIds', async () => {
    const now = Date.now();
    const material = {
      id: 'm1', title: '已有资料', type: 'article' as const, url: 'https://test.com',
      tags: [], difficulty: 'beginner' as const, status: 'not-started' as const,
      learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
      nodeIds: ['ds-1.1-concept'],
      createdAt: now, updatedAt: now,
    };

    render(
      <MaterialFormModal material={material} learningPathId={null} onClose={vi.fn()} />,
    );

    await waitFor(() => {
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes.length).toBeGreaterThan(0);
    });

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes[0]).toBeChecked();
  });
});
