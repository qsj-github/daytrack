import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { SmartRecommendationPanel } from '../SmartRecommendationPanel';

describe('SmartRecommendationPanel', () => {
  it('renders empty state when no recommendations', () => {
    render(<SmartRecommendationPanel items={[]} onPractice={vi.fn()} onViewFullGraph={vi.fn()} />);
    expect(screen.getByText(/暂无复习推荐/)).toBeTruthy();
  });

  it('renders recommendation items and handles practice click', () => {
    const onPractice = vi.fn();
    const items = [
      { nodeName: '二叉树', masteryScore: 30, recommendedCount: 5 },
      { nodeName: '排序', masteryScore: 0, recommendedCount: 3 },
    ];
    render(<SmartRecommendationPanel items={items} onPractice={onPractice} onViewFullGraph={vi.fn()} />);
    expect(screen.getByText('二叉树')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
    fireEvent.click(screen.getByText('练 5 题'));
    expect(onPractice).toHaveBeenCalledWith('二叉树');
  });

  it('handles view full graph click', () => {
    const onViewFullGraph = vi.fn();
    render(
      <SmartRecommendationPanel
        items={[{ nodeName: '图', masteryScore: 60, recommendedCount: 3 }]}
        onPractice={vi.fn()}
        onViewFullGraph={onViewFullGraph}
      />
    );
    fireEvent.click(screen.getByText(/查看完整知识图谱/));
    expect(onViewFullGraph).toHaveBeenCalledTimes(1);
  });
});
