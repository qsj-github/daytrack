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
  const onAnswer = (onAnswerProp ?? vi.fn()) as ReturnType<typeof vi.fn>;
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

  it('does not call onAnswer immediately on click (300ms grace period)', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('calls onAnswer after 300ms pending window', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    act(() => { vi.advanceTimersByTime(300); });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const [callQid, callAns, signals] = onAnswer.mock.calls[0];
    expect(callQid).toBe('q1');
    expect(callAns).toBe('A');
    expect(signals).toMatchObject({
      firstOption: 'A',
      optionChangeCount: 0,
    });
    expect(typeof signals!.responseTimeMs).toBe('number');
  });

  it('switches selection if another option clicked within 300ms', () => {
    const onAnswer = renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    act(() => { vi.advanceTimersByTime(150); });
    fireEvent.click(screen.getByText(/opt2/));
    act(() => { vi.advanceTimersByTime(300); });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const [callQid, callAns, signals] = onAnswer.mock.calls[0];
    expect(callQid).toBe('q1');
    expect(callAns).toBe('B');
    expect(signals).toMatchObject({ firstOption: 'A', optionChangeCount: 1 });
  });

  it('flushes pending submission immediately when question changes (data loss prevention)', () => {
    const onAnswer = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <PracticeCard question={baseQuestion} onAnswer={onAnswer} flowPhase="idle" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).not.toHaveBeenCalled();

    const q2: PracticeQuestion = { ...baseQuestion, id: 'q2', question: 'Q2' };
    act(() => {
      rerender(
        <MemoryRouter>
          <PracticeCard question={q2} onAnswer={onAnswer} flowPhase="idle" />
        </MemoryRouter>,
      );
    });

    expect(onAnswer).toHaveBeenCalledTimes(1);
    const [callQid, callAns] = onAnswer.mock.calls[0];
    expect(callQid).toBe('q1');
    expect(callAns).toBe('A');
  });

  it('submits immediately in exam mode (no pending)', () => {
    const onAnswer = renderCard({ isExamMode: true });
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const [callQid, callAns] = onAnswer.mock.calls[0];
    expect(callQid).toBe('q1');
    expect(callAns).toBe('A');
  });
});
