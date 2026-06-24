import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { ChapterWeaknessList } from '../ChapterWeaknessList';

describe('ChapterWeaknessList', () => {
  it('renders weakness items with accuracy', () => {
    const items = [
      { name: '树', correct: 3, total: 10 },
      { name: '图', correct: 7, total: 10 },
    ];
    render(<ChapterWeaknessList items={items} />);
    expect(screen.getByText('树')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
    expect(screen.getByText('图')).toBeTruthy();
    expect(screen.getByText('70%')).toBeTruthy();
  });

  it('returns null when items are empty', () => {
    const { container } = render(<ChapterWeaknessList items={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
