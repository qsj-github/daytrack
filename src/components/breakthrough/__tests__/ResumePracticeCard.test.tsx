import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ResumePracticeCard } from '../ResumePracticeCard';
import type { LastSessionSnapshot, PracticeQuestion } from '../../../types';

const FIXED_NOW = new Date('2026-06-15T12:00:00Z').getTime();

function makeSession(overrides: Partial<LastSessionSnapshot> = {}): LastSessionSnapshot {
  return {
    mode: 'chapter',
    subject: 'ds',
    chapter: 'tree',
    questions: [{ id: 'q-1' }, { id: 'q-2' }, { id: 'q-3' }] as unknown as PracticeQuestion[],
    results: {
      'q-1': { question: { id: 'q-1' } as unknown as PracticeQuestion, userAnswer: 'A', isCorrect: true, answeredAt: FIXED_NOW - 60000 },
    },
    finishedAt: FIXED_NOW - 5 * 60 * 1000,
    examElapsed: 120,
    ...overrides,
  };
}

describe('ResumePracticeCard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders resume prompt with subject and progress', () => {
    render(<ResumePracticeCard session={makeSession()} subjectName="数据结构" onResume={vi.fn()} onAbandon={vi.fn()} />);
    expect(screen.getByText(/断点续练/)).toBeTruthy();
    expect(screen.getByText(/继续上次练习/)).toBeTruthy();
    expect(screen.getByText(/数据结构/)).toBeTruthy();
    expect(screen.getByText(/5 分钟前/)).toBeTruthy();
  });

  it('calls onResume when continue button clicked', () => {
    const onResume = vi.fn();
    render(<ResumePracticeCard session={makeSession()} subjectName="数据结构" onResume={onResume} onAbandon={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('calls onAbandon when abandon button clicked', () => {
    const onAbandon = vi.fn();
    render(<ResumePracticeCard session={makeSession()} subjectName="数据结构" onResume={vi.fn()} onAbandon={onAbandon} />);
    fireEvent.click(screen.getByText('放弃'));
    expect(onAbandon).toHaveBeenCalledTimes(1);
  });

  it('formats time ago for just now', () => {
    render(<ResumePracticeCard session={makeSession({ finishedAt: FIXED_NOW - 1000 })} subjectName="数据结构" onResume={vi.fn()} onAbandon={vi.fn()} />);
    expect(screen.getByText(/刚刚/)).toBeTruthy();
  });

  it('formats time ago for days', () => {
    render(<ResumePracticeCard session={makeSession({ finishedAt: FIXED_NOW - 3 * 24 * 60 * 60 * 1000 })} subjectName="数据结构" onResume={vi.fn()} onAbandon={vi.fn()} />);
    expect(screen.getByText(/3 天前/)).toBeTruthy();
  });

  it('caps progress display when all questions answered (legacy data)', () => {
    // 旧数据中可能存在全部答完的快照，进度不应显示"第 4 题 / 3 题"
    const session = makeSession({
      results: {
        'q-1': { question: { id: 'q-1' } as unknown as PracticeQuestion, userAnswer: 'A', isCorrect: true, answeredAt: FIXED_NOW - 60000 },
        'q-2': { question: { id: 'q-2' } as unknown as PracticeQuestion, userAnswer: 'B', isCorrect: false, answeredAt: FIXED_NOW - 50000 },
        'q-3': { question: { id: 'q-3' } as unknown as PracticeQuestion, userAnswer: 'C', isCorrect: true, answeredAt: FIXED_NOW - 40000 },
      },
    });
    render(<ResumePracticeCard session={session} subjectName="数据结构" onResume={vi.fn()} onAbandon={vi.fn()} />);
    expect(screen.getByText(/继续上次练习/)).toBeTruthy();
    expect(screen.queryByText(/第 4 题/)).toBeNull();
  });
});
