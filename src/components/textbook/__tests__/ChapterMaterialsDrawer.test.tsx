import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { ChapterMaterialsDrawer } from '../ChapterMaterialsDrawer';
import { useMaterialStore } from '@/store/useMaterialStore';

// mock react-router-dom 的 Link
vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
}));

describe('ChapterMaterialsDrawer', () => {
  beforeEach(() => {
    useMaterialStore.setState({
      materials: [],
      isLoading: false,
    });
  });

  it('无关联资料时显示空状态 + 引导', () => {
    const { container } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );

    expect(container.textContent).toContain('本章暂无关联资料');
    expect(container.textContent).toContain('可在资料库添加');
  });

  it('有关联资料时显示资料列表', async () => {
    const now = Date.now();
    useMaterialStore.setState({
      materials: [
        {
          id: 'm1', title: '栈的思维导图', type: 'article', url: 'https://example.com/stack',
          tags: [], difficulty: 'beginner', status: 'not-started',
          learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
          nodeIds: ['ds-3.1-stack-concept'],
          createdAt: now, updatedAt: now,
        },
      ],
    });

    const { container } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-3.1-stack-concept" onClose={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain('栈的思维导图');
    });
  });

  it('nodeId 切换时重新查询', async () => {
    const now = Date.now();
    useMaterialStore.setState({
      materials: [
        {
          id: 'm1', title: '栈资料', type: 'article', url: 'https://example.com/stack',
          tags: [], difficulty: 'beginner', status: 'not-started',
          learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
          nodeIds: ['ds-3.1-stack-concept'],
          createdAt: now, updatedAt: now,
        },
        {
          id: 'm2', title: '队列资料', type: 'pdf', url: null,
          tags: [], difficulty: 'intermediate', status: 'in-progress',
          learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
          nodeIds: ['ds-3.3-queue-concept'],
          createdAt: now, updatedAt: now,
        },
      ],
    });

    const { container, rerender } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-3.1-stack-concept" onClose={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain('栈资料');
      expect(container.textContent).not.toContain('队列资料');
    });

    rerender(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-3.3-queue-concept" onClose={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain('队列资料');
      expect(container.textContent).not.toContain('栈资料');
    });
  });

  it('点击 article 卡片打开外链', async () => {
    const now = Date.now();
    useMaterialStore.setState({
      materials: [
        {
          id: 'm1', title: '外链文章', type: 'article', url: 'https://example.com/article',
          tags: [], difficulty: 'beginner', status: 'not-started',
          learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
          nodeIds: ['ds-1.1-concept'],
          createdAt: now, updatedAt: now,
        },
      ],
    });

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const { container } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain('外链文章');
    });

    const link = container.querySelector('a[href="https://example.com/article"]');
    expect(link).toBeTruthy();
    fireEvent.click(link!);

    expect(openSpy).toHaveBeenCalledWith('https://example.com/article', '_blank', 'noopener,noreferrer');
    openSpy.mockRestore();
  });

  it('关闭按钮触发 onClose', () => {
    const onClose = vi.fn();
    const { container } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={onClose} />,
    );

    const closeBtn = container.querySelector('button[aria-label="关闭"]') as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalled();
  });
});
