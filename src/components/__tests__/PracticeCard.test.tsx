import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PracticeCard } from '../PracticeCard';
import { getOptionState } from '@/utils/optionState';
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
  type OnAnswer = NonNullable<Parameters<typeof PracticeCard>[0]['onAnswer']>;
  const onAnswer = (onAnswerProp ?? vi.fn<OnAnswer>()) as Mock<OnAnswer> & OnAnswer;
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

describe('PracticeCard option states (A1 五态)', () => {
  const base = {
    multi: false,
    isExamMode: false,
    isAnswered: false,
    selected: '',
    multiSelected: new Set<string>(),
    userAnswer: undefined,
    answer: 'B',
  };

  it('getOptionState: 未答默认/选中', () => {
    expect(getOptionState({ ...base, letter: 'A' })).toBe('default');
    expect(getOptionState({ ...base, letter: 'B', selected: 'B' })).toBe('selected');
  });

  it('getOptionState: 答对 → 正确项 correct、其余 default', () => {
    const input = { ...base, isAnswered: true, userAnswer: 'B' };
    expect(getOptionState({ ...input, letter: 'B' })).toBe('correct');
    expect(getOptionState({ ...input, letter: 'A' })).toBe('default');
  });

  it('getOptionState: 答错 → 正确项 correct、误选项 wrong', () => {
    const input = { ...base, isAnswered: true, userAnswer: 'A' };
    expect(getOptionState({ ...input, letter: 'B' })).toBe('correct');
    expect(getOptionState({ ...input, letter: 'A' })).toBe('wrong');
    expect(getOptionState({ ...input, letter: 'C' })).toBe('default');
  });

  it('getOptionState: 多选逐项判定', () => {
    const input = {
      ...base,
      multi: true,
      isAnswered: true,
      userAnswer: 'A,D',
      multiSelected: new Set(['A', 'D']),
    };
    expect(getOptionState({ ...input, letter: 'A' })).toBe('wrong'); // 选了但不在答案
    expect(getOptionState({ ...input, letter: 'B' })).toBe('correct');
    expect(getOptionState({ ...input, letter: 'D' })).toBe('wrong');
  });

  it('getOptionState: 考试模式选中即 selected、不判对错', () => {
    const input = { ...base, isExamMode: true, selected: 'A', isAnswered: true, userAnswer: 'A' };
    expect(getOptionState({ ...input, letter: 'A' })).toBe('selected');
    expect(getOptionState({ ...input, letter: 'B' })).toBe('default');
  });

  it('渲染: 答对后正确项 data-option-state=correct 且带 ✓ 图标', () => {
    renderCard({ isAnswered: true, userAnswer: 'B', flowPhase: 'reviewing' });
    const correctBtn = screen.getByRole('button', { name: /opt2/ });
    expect(correctBtn.getAttribute('data-option-state')).toBe('correct');
    expect(correctBtn.querySelector('svg')).not.toBeNull();
  });

  it('渲染: 答错后误选项 wrong + ✗，正确项 correct + ✓', () => {
    renderCard({ isAnswered: true, userAnswer: 'A', flowPhase: 'reviewing' });
    const wrongBtn = screen.getByRole('button', { name: /opt1/ });
    const correctBtn = screen.getByRole('button', { name: /opt2/ });
    expect(wrongBtn.getAttribute('data-option-state')).toBe('wrong');
    expect(correctBtn.getAttribute('data-option-state')).toBe('correct');
    expect(wrongBtn.querySelector('svg')).not.toBeNull();
    expect(correctBtn.querySelector('svg')).not.toBeNull();
  });

  it('渲染: 未答选中 data-option-state=selected', () => {
    renderCard();
    fireEvent.click(screen.getByText(/opt1/));
    const btn = screen.getByRole('button', { name: /opt1/ });
    expect(btn.getAttribute('data-option-state')).toBe('selected');
  });
});

describe('PracticeCard A2 锚点联动', () => {
  it('hover 选项上报段落索引，离开上报 null', () => {
    const onOptionFocus = vi.fn();
    render(
      <MemoryRouter>
        <PracticeCard
          question={baseQuestion}
          onAnswer={vi.fn()}
          flowPhase="idle"
          paragraphIndex={2}
          onOptionFocus={onOptionFocus}
        />
      </MemoryRouter>,
    );
    const option = screen.getByRole('button', { name: /opt1/ });
    fireEvent.mouseEnter(option);
    expect(onOptionFocus).toHaveBeenCalledWith(2);
    fireEvent.mouseLeave(option);
    expect(onOptionFocus).toHaveBeenCalledWith(null);
  });

  it('无 paragraphIndex 时不触发 onOptionFocus', () => {
    const onOptionFocus = vi.fn();
    render(
      <MemoryRouter>
        <PracticeCard
          question={baseQuestion}
          onAnswer={vi.fn()}
          flowPhase="idle"
          onOptionFocus={onOptionFocus}
        />
      </MemoryRouter>,
    );
    fireEvent.mouseEnter(screen.getByRole('button', { name: /opt1/ }));
    expect(onOptionFocus).not.toHaveBeenCalled();
  });
});

// 主观题答后展示：2019/2020 英语二 046 删除 referenceAnswer 后回退 answer，
// 标签应与仍带 referenceAnswer 的年份一致（参考译文/参考范文），且不与
// referenceAnswer 块重复渲染（同一译文出现两个块属于展示缺陷）。
describe('PracticeCard subjective answer display', () => {
  const translationQ: PracticeQuestion = {
    ...baseQuestion,
    id: 't1',
    type: 'translation',
    question: '将下列文字翻译成中文:',
    options: [],
    answer: '黄皮书参考译文内容',
  };

  const answeredProps = {
    isAnswered: true,
    userAnswer: '我的作答内容',
    flowPhase: 'reviewing' as const,
  };

  it('translation without referenceAnswer shows 参考译文 label (falls back to answer)', () => {
    renderCard({ question: translationQ, ...answeredProps });

    expect(screen.getByText('参考译文')).toBeInTheDocument();
    expect(screen.queryByText('正确答案')).toBeNull();
    expect(screen.getByText('黄皮书参考译文内容')).toBeInTheDocument();
  });

  it('translation with referenceAnswer shows single 参考译文 block (no duplicate 正确答案)', () => {
    const q: PracticeQuestion = { ...translationQ, referenceAnswer: '独立参考译文内容' };
    renderCard({ question: q, ...answeredProps });

    expect(screen.getAllByText('参考译文')).toHaveLength(1);
    expect(screen.queryByText('正确答案')).toBeNull();
    expect(screen.getByText('独立参考译文内容')).toBeInTheDocument();
    expect(screen.queryByText('黄皮书参考译文内容')).toBeNull();
  });

  it('writing without referenceAnswer shows 参考范文 label', () => {
    const q: PracticeQuestion = {
      ...translationQ,
      id: 'w1',
      type: 'writing',
      question: 'Write an essay based on the chart.',
      answer: '黄皮书范文内容',
    };
    renderCard({ question: q, ...answeredProps });

    expect(screen.getByText('参考范文')).toBeInTheDocument();
    expect(screen.queryByText('正确答案')).toBeNull();
    expect(screen.getByText('黄皮书范文内容')).toBeInTheDocument();
  });

  it('choice question keeps 正确答案 label', () => {
    renderCard({ ...answeredProps, userAnswer: 'A' });

    expect(screen.getByText('正确答案')).toBeInTheDocument();
    expect(screen.queryByText('参考译文')).toBeNull();
    expect(screen.queryByText('参考范文')).toBeNull();
  });
});
