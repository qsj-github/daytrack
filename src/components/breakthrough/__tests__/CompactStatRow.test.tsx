import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { CompactStatRow } from '../CompactStatRow';

describe('CompactStatRow', () => {
  it('renders multiple stats', () => {
    const stats = [
      { label: '错题总数', value: 12 },
      { label: '薄弱知识点', value: 3 },
      { label: '近期正确率', value: '68%', change: '近 20 题' },
    ];
    render(<CompactStatRow stats={stats} />);
    expect(screen.getByText('错题总数')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('68%')).toBeTruthy();
    expect(screen.getByText(/近 20 题/)).toBeTruthy();
  });

  it('renders empty without errors', () => {
    const { container } = render(<CompactStatRow stats={[]} />);
    expect(container.firstChild).toBeTruthy();
  });
});
