/**
 * MaterialLinker（任务关联资料选择器）回归测试。
 * 背景：useTaskStore.linkToMaterial/unlinkMaterial 此前无 UI 调用，
 * linkedMaterialIds 永远为空（死功能）；本组件补齐选择器入口。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MaterialLinker } from '../MaterialLinker';
import { db } from '../../lib/db';

beforeEach(async () => {
  await db.materials.clear();
});

function seed(count: number): void {
  for (let i = 0; i < count; i++) {
    void db.materials.put({
      id: `mat-${i}`,
      title: `操作系统讲义 ${i}`,
      type: 'pdf',
      url: null,
      tags: [],
      difficulty: 'intermediate',
      status: 'in-progress',
      learningPathId: null,
      order: i,
      aiNoteId: null,
      summary: '',
      mermaidCode: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }
}

describe('MaterialLinker', () => {
  it('渲染候选资料并支持点选关联', async () => {
    seed(2);
    const onLink = vi.fn();
    render(<MaterialLinker linkedIds={[]} onLink={onLink} onUnlink={vi.fn()} />);

    const candidate = await screen.findByText('操作系统讲义 0');
    fireEvent.click(candidate);
    expect(onLink).toHaveBeenCalledWith('mat-0');
  });

  it('已关联资料展示可移除，且不再出现在候选列表', async () => {
    seed(2);
    const onUnlink = vi.fn();
    render(<MaterialLinker linkedIds={['mat-1']} onLink={vi.fn()} onUnlink={onUnlink} />);

    // 候选列表只显示未关联的 mat-0
    expect(await screen.findByText('操作系统讲义 0')).toBeInTheDocument();
    expect(screen.getByText('操作系统讲义 1')).toBeInTheDocument(); // 已关联区展示

    // 点击已关联行的 X 按钮触发取消关联
    fireEvent.click(screen.getByRole('button', { name: '取消关联 操作系统讲义 1' }));
    expect(onUnlink).toHaveBeenCalledWith('mat-1');
  });

  it('关键词过滤候选；无匹配时提示空态', async () => {
    seed(2);
    render(<MaterialLinker linkedIds={[]} onLink={vi.fn()} onUnlink={vi.fn()} />);

    await screen.findByText('操作系统讲义 0');
    fireEvent.change(screen.getByPlaceholderText('搜索资料标题...'), { target: { value: '不存在' } });

    expect(screen.queryByText('操作系统讲义 0')).toBeNull();
    expect(screen.getByText('没有匹配的资料')).toBeInTheDocument();
  });

  it('资料库为空时提示空态', async () => {
    render(<MaterialLinker linkedIds={[]} onLink={vi.fn()} onUnlink={vi.fn()} />);
    expect(await screen.findByText('资料库暂无资料')).toBeInTheDocument();
  });
});
