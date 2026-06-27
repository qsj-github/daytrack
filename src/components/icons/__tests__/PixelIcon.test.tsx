import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { PixelIcon } from '@/components/icons/PixelIcon';

describe('PixelIcon', () => {
  it('渲染 Bug 图标', () => {
    const { container } = render(<PixelIcon.Bug size={16} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('height')).toBe('16');
  });

  it('渲染 Settings 图标', () => {
    const { container } = render(<PixelIcon.Settings />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('渲染 Moon 图标', () => {
    const { container } = render(<PixelIcon.Moon />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('渲染 Sun 图标', () => {
    const { container } = render(<PixelIcon.Sun />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('通过 name prop 渲染对应图标', () => {
    const { container } = render(<PixelIcon name="bug" size={20} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('width')).toBe('20');
  });

  it('使用具体颜色填充（非 currentColor）', () => {
    const { container } = render(<PixelIcon.Bug />);
    const rects = container.querySelectorAll('rect');
    expect(rects.length).toBeGreaterThan(0);
    rects.forEach((r) => {
      const fill = r.getAttribute('fill');
      expect(fill).toBeTruthy();
      expect(fill).not.toBe('currentColor');
    });
  });

  it('透传 className', () => {
    const { container } = render(<PixelIcon.Bug className="test-class" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('class')).toContain('test-class');
  });

  it('包含 rect 元素（像素风网格）', () => {
    const { container } = render(<PixelIcon.Bug />);
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(3);
  });
});
