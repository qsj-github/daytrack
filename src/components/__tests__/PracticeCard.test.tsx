import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PracticeCard } from '../PracticeCard';
import type { PracticeQuestion } from '@/types';

const baseQuestion: PracticeQuestion = {
  id: 'q1',
  type: 'choice',
  question: 'Test question',
  options: ['A. opt1', 'B. opt2', 'C. opt3', 'D. opt4'],
  answer: 'B',
  explanation: 'exp',
  source: 'textbook',
  subject: 'test',
  difficulty: 'medium',
};

const renderCard = (props: Partial<Parameters<typeof PracticeCard>[0]> = {}) => {
  const { onAnswer: onAnswerProp, ...rest } = props;
  const onAnswer = onAnswerProp ?? vi.fn();
  render(
    <MemoryRouter>
      <PracticeCard
        question={baseQuestion}
        onAnswer={onAnswer}
        flowPhase="idle"
        {...rest}
      />
    </MemoryRouter>,
  );
  return onAnswer;
};

describe('PracticeCard single-choice pending', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('does not call onAnswer immediately on click', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('calls onAnswer after 300ms pending window', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    act(() => { vi.advanceTimersByTime(300); });
    expect(onAnswer).toHaveBeenCalledWith('q1', 'A');
  });

  it('switches selection if another option clicked within 300ms', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    act(() => { vi.advanceTimersByTime(150); });
    fireEvent.click(screen.getByText(/opt2/));
    act(() => { vi.advanceTimersByTime(300); });
    expect(onAnswer).toHaveBeenCalledWith('q1', 'B');
    expect(onAnswer).not.toHaveBeenCalledWith('q1', 'A');
  });

  it('submits immediately in exam mode (no pending)', () => {
    const onAnswer = renderCard({ isExamMode: true });
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).toHaveBeenCalledWith('q1', 'A');
  });
});
