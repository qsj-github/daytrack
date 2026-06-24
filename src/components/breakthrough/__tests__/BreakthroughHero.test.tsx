import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BreakthroughHero } from '../BreakthroughHero';

describe('BreakthroughHero', () => {
  it('renders recommended chapters and analysis', () => {
    render(
      <BreakthroughHero
        subjectName="数据结构"
        recommendedChapters={['树', '图']}
        wrongCount={12}
        onStart={vi.fn()}
      />
    );
    expect(screen.getByText(/今日推荐/)).toBeTruthy();
    expect(screen.getByText(/优先突破：树、图/)).toBeTruthy();
    expect(screen.getByText(/基于 12 道错题分析/)).toBeTruthy();
  });

  it('renders fallback when no recommendations', () => {
    render(
      <BreakthroughHero
        subjectName="数据结构"
        recommendedChapters={[]}
        wrongCount={0}
        onStart={vi.fn()}
      />
    );
    expect(screen.getByText(/开始 数据结构 练习/)).toBeTruthy();
    expect(screen.getByText(/完成今日目标/)).toBeTruthy();
  });

  it('calls onStart when button clicked', () => {
    const onStart = vi.fn();
    render(
      <BreakthroughHero
        subjectName="数据结构"
        recommendedChapters={['树']}
        wrongCount={5}
        onStart={onStart}
      />
    );
    fireEvent.click(screen.getByText(/开始今日突破/));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
