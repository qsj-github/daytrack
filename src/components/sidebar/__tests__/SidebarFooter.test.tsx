import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SidebarFooter } from '@/components/sidebar/SidebarFooter';

describe('SidebarFooter', () => {
  it('不再渲染设置入口（设置已移入顶部用户下拉）', () => {
    render(
      <MemoryRouter>
        <SidebarFooter />
      </MemoryRouter>
    );
    expect(screen.queryByText('设置')).toBeNull();
  });

  it('渲染深色模式切换', () => {
    render(
      <MemoryRouter>
        <SidebarFooter />
      </MemoryRouter>
    );
    // 文案可能是"深色模式"或"浅色模式"
    expect(screen.getByText(/模式/)).toBeTruthy();
  });

  it('渲染反馈问题入口', () => {
    render(
      <MemoryRouter>
        <SidebarFooter />
      </MemoryRouter>
    );
    expect(screen.getByText('反馈问题')).toBeTruthy();
  });

  it('使用像素风 SVG 图标（非 lucide）', () => {
    const { container } = render(
      <MemoryRouter>
        <SidebarFooter />
      </MemoryRouter>
    );
    // PixelIcon 渲染的 svg 有 shape-rendering="crispEdges" 属性
    // (React 会将 SVG presentation attribute shapeRendering 序列化为 kebab-case)
    const pixelSvgs = container.querySelectorAll('svg[shape-rendering="crispEdges"]');
    expect(pixelSvgs.length).toBeGreaterThanOrEqual(2);
  });
});
