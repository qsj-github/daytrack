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
    const [callQid, callAns, signals] = onAnswer.mock.calls[0]!;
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
    const [callQid, callAns, signals] = onAnswer.mock.calls[0]!;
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
    const [callQid, callAns] = onAnswer.mock.calls[0]!;
    expect(callQid).toBe('q1');
    expect(callAns).toBe('A');
  });

  it('submits immediately in exam mode (no pending)', () => {
    const onAnswer = renderCard({ isExamMode: true });
    fireEvent.click(screen.getByText(/opt1/));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const [callQid, callAns] = onAnswer.mock.calls[0]!;
    expect(callQid).toBe('q1');
    expect(callAns).toBe('A');
  });
});

describe('PracticeCard AI explanation sources', () => {
  it('renders clickable source links when aiExplanation contains rawSources with chapter metadata', () => {
    const mockNavigate = vi.fn();
    const questionWithChapter = { ...baseQuestion, subject: 'ds', chapter: '线性表' };
    render(
      <MemoryRouter>
        <PracticeCard
          question={questionWithChapter}
          onAnswer={vi.fn()}
          isAnswered={true}
          userAnswer="A"
          flowPhase="reviewing"
          aiExplanation={{
            id: 'exp-1',
            questionId: 'q1',
            explanation: '解析内容',
            knowledgePoint: '',
            rawSources: [
              { text: '来源一', score: 0.9, collection: 'textbook', metadata: { source: 'textbook', chapter: '线性表' } },
              { text: '来源二', score: 0.8, collection: 'knowledge', metadata: { source: 'knowledge' } },
            ],
            createdAt: Date.now(),
            expiresAt: Date.now() + 100000,
          }}
          onNavigateToTextbook={mockNavigate}
        />
      </MemoryRouter>,
    );

    const linkedSource = screen.getByRole('button', { name: /来源一/ });
    expect(linkedSource).toBeInTheDocument();
    fireEvent.click(linkedSource);
    expect(mockNavigate).toHaveBeenCalledWith('ds', '线性表');

    const plainSource = screen.getByText(/来源二/);
    expect(plainSource).toBeInTheDocument();
  });

  it('renders clickable knowledge tag when question has chapter', () => {
    const mockNavigate = vi.fn();
    const questionWithChapter = { ...baseQuestion, subject: 'ds', chapter: '线性表' };
    render(
      <MemoryRouter>
        <PracticeCard
          question={questionWithChapter}
          onAnswer={vi.fn()}
          isAnswered={true}
          userAnswer="A"
          flowPhase="reviewing"
          aiExplanation={{
            id: 'exp-1',
            questionId: 'q1',
            explanation: '解析内容',
            knowledgePoint: '',
            createdAt: Date.now(),
            expiresAt: Date.now() + 100000,
          }}
          onNavigateToTextbook={mockNavigate}
        />
      </MemoryRouter>,
    );

    const tag = screen.getByRole('button', { name: /本题知识点：线性表/ });
    expect(tag).toBeInTheDocument();
    fireEvent.click(tag);
    expect(mockNavigate).toHaveBeenCalledWith('ds', '线性表');
  });
});
