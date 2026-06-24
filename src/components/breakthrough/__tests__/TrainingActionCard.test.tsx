import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { TrainingActionCard } from '../TrainingActionCard';

describe('TrainingActionCard', () => {
  it('renders action title and description', () => {
    const action = {
      id: 'wrong',
      icon: '🔥',
      iconBg: '#fff1f0',
      title: '错题重做',
      badge: '5',
      badgeColor: '#ff4d4f',
      description: '针对近期错题进行集中突破。',
      buttonText: '开始错题重做',
      onClick: vi.fn(),
    };
    render(<TrainingActionCard action={action} />);
    expect(screen.getByText('错题重做')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText(/针对近期错题/)).toBeTruthy();
  });

  it('triggers onClick when button clicked', () => {
    const onClick = vi.fn();
    const action = {
      id: 'mock',
      icon: '⏱️',
      iconBg: '#f6ffed',
      title: '模拟考试',
      description: '全真随机组卷。',
      buttonText: '进入模拟考试',
      buttonVariant: 'secondary' as const,
      onClick,
    };
    render(<TrainingActionCard action={action} />);
    fireEvent.click(screen.getByText('进入模拟考试 →'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
