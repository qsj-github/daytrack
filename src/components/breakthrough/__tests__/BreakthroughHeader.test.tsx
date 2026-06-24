import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { BreakthroughHeader } from '../BreakthroughHeader';

describe('BreakthroughHeader', () => {
  it('renders title and description', () => {
    render(<BreakthroughHeader todayPracticed={5} dailyGoal={20} streak={3} />);
    expect(screen.getByText('专项突破')).toBeTruthy();
    expect(screen.getByText(/针对薄弱环节精准训练/)).toBeTruthy();
  });

  it('displays today practice progress', () => {
    render(<BreakthroughHeader todayPracticed={12} dailyGoal={30} streak={5} />);
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('30')).toBeTruthy();
    expect(screen.getByText(/今日已练/)).toBeTruthy();
  });

  it('displays streak days', () => {
    render(<BreakthroughHeader todayPracticed={0} dailyGoal={20} streak={7} />);
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText(/连续打卡/)).toBeTruthy();
  });
});
