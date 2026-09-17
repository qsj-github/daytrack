/**
 * PracticePage A2 选项 ↔ 原文段落锚点联动回归测试。
 *
 * 回归背景：段落锚点曾因 `!isExamMode` 门控而失效——英语原文只在考试模式渲染，
 * 锚点联动也必须在此模式下可用。测试锁定两条关键行为：
 * 1. 考试模式下段落徽章（¶ N）可见、hover 选项联动高亮原文段落、移出后取消；
 * 2. 作答后高亮固定在定位段落，hover 不再改变；
 * 3. 切题后徽章随题更新、高亮清空。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PracticePage } from '@/pages/PracticePage';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { PracticeQuestion } from '@/types';

const { mockToast } = vi.hoisted(() => ({
  mockToast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn(), loading: vi.fn() }),
}));

vi.mock('react-hot-toast', () => ({ default: mockToast, __esModule: true }));

const SECTION = 'Reading Comprehension Part A';

function makeReadingQ(id: string): PracticeQuestion {
  return {
    id,
    type: 'choice',
    question: `<p>题干 ${id}</p>`,
    options: ['A. 选项一', 'B. 选项二', 'C. 选项三', 'D. 选项四'],
    answer: 'A',
    source: 'exam',
    sourceLabel: '测试真题',
    subject: '英语二',
    difficulty: 'medium',
    year: 2024,
    section: SECTION,
    passage: '第一段内容。\n\n第二段内容。\n\n第三段内容。',
  };
}

// 3 段文章 + 2 道阅读题（题号 41/42）：41 → ¶1（索引 0），42 → ¶3（索引 2）
const Q1 = makeReadingQ('exam-英语二-2024-041');
const Q2 = makeReadingQ('exam-英语二-2024-042');

function startExamAt(index: number, results: Record<string, unknown> = {}) {
  usePracticeStore.setState({
    mode: 'exam',
    subject: 'exam-英语二-2024',
    questions: [Q1, Q2],
    currentIndex: index,
    currentQuestion: index === 0 ? Q1 : Q2,
    results: results as never,
    isFinished: false,
    examTimeLimit: 0,
    examStartTime: null,
    examElapsed: 0,
    flowPhase: 'idle',
    lastSubmitCorrect: null,
  });
}

function activeParagraphEls(): string[] {
  return Array.from(document.querySelectorAll('[data-paragraph-index].paragraph-active')).map(
    el => el.getAttribute('data-paragraph-index') ?? '',
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuthStore.setState({ currentUser: { id: 'u-test', username: 'tester' } as never, isAuthenticated: true });
});

afterEach(() => cleanup());

describe('PracticePage A2 段落锚点联动', () => {
  it('考试模式：段落徽章可见，hover 选项联动高亮原文段落，移出后取消', () => {
    startExamAt(0);
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    // 徽章显示：第 41 题插值定位到 ¶1
    expect(screen.getByText('¶ 1')).toBeTruthy();
    // 原文三段全部渲染
    expect(screen.getByText(/第一段内容/)).toBeTruthy();
    expect(screen.getByText(/第三段内容/)).toBeTruthy();

    // hover 选项 → 段落 0 高亮（此前被 !isExamMode 门控，永远无法触发）
    const optA = document.querySelector('[data-option-letter="A"]');
    expect(optA).toBeTruthy();
    fireEvent.mouseEnter(optA as Element);
    expect(activeParagraphEls()).toEqual(['0']);

    // 移出 → 高亮取消
    fireEvent.mouseLeave(optA as Element);
    expect(activeParagraphEls()).toEqual([]);
  });

  it('作答后高亮固定在定位段落，hover 不再移动', () => {
    startExamAt(0, {
      [Q1.id]: { question: Q1, userAnswer: 'A', isCorrect: true, answeredAt: Date.now() },
    });
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    // 提交后 effect 固定定位到 ¶1（索引 0），无需 hover
    expect(activeParagraphEls()).toEqual(['0']);

    // hover 其他选项不改变高亮
    const optD = document.querySelector('[data-option-letter="D"]');
    expect(optD).toBeTruthy();
    fireEvent.mouseEnter(optD as Element);
    fireEvent.mouseLeave(optD as Element);
    expect(activeParagraphEls()).toEqual(['0']);
  });

  it('切题后徽章随题更新、高亮清空', () => {
    startExamAt(0);
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    // 切到第 42 题
    fireEvent.click(screen.getByRole('button', { name: '42' }));
    // 徽章更新为 ¶3
    expect(screen.getByText('¶ 3')).toBeTruthy();
    // 高亮清空（新题未作答）
    expect(activeParagraphEls()).toEqual([]);

    // 再 hover 新题选项 → 高亮段落索引 2
    const optA = document.querySelector('[data-option-letter="A"]');
    expect(optA).toBeTruthy();
    fireEvent.mouseEnter(optA as Element);
    expect(activeParagraphEls()).toEqual(['2']);
  });
});