import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AnswerSheetGrid } from '../AnswerSheetGrid';
import type { PracticeQuestion } from '@/types';

function makeQ(id: string, type: PracticeQuestion['type']): PracticeQuestion {
  return {
    id,
    type,
    question: `题干 ${id}`,
    answer: 'B',
    options: type === 'choice' ? ['A. 1', 'B. 2', 'C. 3', 'D. 4'] : undefined,
    source: 'exam',
    subject: '408计算机统考',
    difficulty: 'medium',
  };
}

// 两名单选 + 一名大题，均带真实题号尾号
const questions = [
  makeQ('exam-408-2022-001', 'choice'),
  makeQ('exam-408-2022-002', 'choice'),
  makeQ('exam-408-2022-041', 'essay'),
];

describe('AnswerSheetGrid 真题答题卡', () => {
  it('分区渲染：显示单项选择题与综合应用题两个分区标签', () => {
    render(
      <AnswerSheetGrid
        questions={questions}
        answers={{}}
        flagged={new Set()}
        currentIndex={0}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByText('答题卡')).toBeInTheDocument();
    expect(screen.getByText('单项选择题（每题 2 分）')).toBeInTheDocument();
    expect(screen.getByText('综合应用题')).toBeInTheDocument();
  });

  it('每个格子以真实题号展示，且点击触发 onSelect(index)', () => {
    const onSelect = vi.fn();
    render(
      <AnswerSheetGrid
        questions={questions}
        answers={{}}
        flagged={new Set()}
        currentIndex={0}
        onSelect={onSelect}
      />,
    );
    // 单选格子 title 用题号；大题题号 41 也应可点
    expect(screen.getByTitle('第 1 题')).toBeInTheDocument();
    expect(screen.getByTitle('第 2 题')).toBeInTheDocument();
    expect(screen.getByTitle('第 41 题')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('第 2 题'));  // index 1
    expect(onSelect).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTitle('第 41 题')); // index 2
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('被标记题目 title 带"已标记"标注', () => {
    render(
      <AnswerSheetGrid
        questions={questions}
        answers={{}}
        flagged={new Set(['exam-408-2022-002'])}
        currentIndex={0}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByTitle('第 2 题（已标记）')).toBeInTheDocument();
  });

  it('仅含大题时仍正确分区且可点击', () => {
    const onSelect = vi.fn();
    render(
      <AnswerSheetGrid
        questions={[makeQ('exam-408-2022-042', 'essay')]}
        answers={{}}
        flagged={new Set()}
        currentIndex={0}
        onSelect={onSelect}
      />,
    );
    // 无单选分区标签（questions 无 choice）
    expect(screen.queryByText('单项选择题（每题 2 分）')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('第 42 题'));
    expect(onSelect).toHaveBeenCalledWith(0);
  });
});