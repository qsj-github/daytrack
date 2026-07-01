import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { ChapterMaterialsDrawer } from '../ChapterMaterialsDrawer';
import { useMaterialStore } from '@/store/useMaterialStore';
import { db } from '@/lib/db';

// mock react-router-dom 的 Link
vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
}));

describe('ChapterMaterialsDrawer', () => {
  beforeEach(async () => {
    useMaterialStore.setState({
      materials: [],
      isLoading: false,
    });
    await db.materials.clear();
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

  it('store materials 为空时自动调 fetchMaterials 加载 DB 数据', async () => {
    // DB 里有资料，但 store materials 为空（模拟用户直接从教材页进入，未访问过资料库）
    const now = Date.now();
    await db.materials.add({
      id: 'm-db', title: 'DB里的资料', type: 'article', url: 'https://example.com/db',
      tags: [], difficulty: 'beginner', status: 'not-started',
      learningPathId: null, order: 0, aiNoteId: null, summary: '', mermaidCode: '',
      nodeIds: ['ds-1.1-concept'],
      createdAt: now, updatedAt: now,
    });
    useMaterialStore.setState({ materials: [] });

    const { container } = render(
      <ChapterMaterialsDrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );

    // 修复前：抽屉只读空 store，永远显示"本章暂无关联资料"
    // 修复后：自动调 fetchMaterials 加载 DB 数据，显示资料
    await waitFor(() => {
      expect(container.textContent).toContain('DB里的资料');
    });
  });

  it('URL 协议非 http/https 时 href 被中和且不打开（防 XSS）', async () => {
    const now = Date.now();
    useMaterialStore.setState({
      materials: [
        {
          id: 'm-xss', title: '恶意链接', type: 'article', url: 'javascript:alert(1)',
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
      expect(container.textContent).toContain('恶意链接');
    });

    const link = container.querySelector('a');
    expect(link).toBeTruthy();
    // href 不应是 javascript: 协议 —— 防止中键/右键"打开链接"绕过 onClick 触发 XSS
    expect(link?.getAttribute('href')).not.toBe('javascript:alert(1)');
    fireEvent.click(link!);

    // 不应调用 window.open（防止 javascript: XSS）
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });
});
