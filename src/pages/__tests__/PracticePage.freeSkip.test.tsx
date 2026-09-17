/**
 * PracticePage 自由跳题回归测试（科目练习与历年真题基础功能对齐）。
 *
 * 回归背景：此前非考试模式的"下一题"按钮与键盘 D/→ 被 isAnswered 锁定，
 * 用户必须作答当前题才能前进，与历年真题模式（可跳过未答题）不一致。
 * 修复目标：非真题模式统一放开——未作答即可点"下一题"/按 D 跳题，
 * 末题无论是否作答均显示"查看结果"并结算（store.nextQuestion 兜底 finishPractice）。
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

const {
  mockGetCached,
  mockGetExplanation,
} = vi.hoisted(() => ({
  mockGetCached: vi.fn(),
  mockGetExplanation: vi.fn(),
}));

vi.mock('@/services/aiExplanationService', () => ({
  getExplanation: mockGetExplanation,
  refreshExplanation: vi.fn(),
  getCachedExplanationLegacy: mockGetCached,
}));

function makeQ(id: string): PracticeQuestion {
  return {
    id,
    type: 'choice',
    question: `<p>题干 ${id}</p>`,
    options: ['A. 选项一', 'B. 选项二', 'C. 选项三', 'D. 选项四'],
    answer: 'A',
    source: 'exam',
    sourceLabel: '测试真题',
    subject: '408',
    difficulty: 'medium',
  };
}

const Q1 = makeQ('exam-408-2024-001');
const Q2 = makeQ('exam-408-2024-002');

/** 章节练习模式，从 index 题开始，全部未作答 */
function startChapterAt(index: number, questions: PracticeQuestion[] = [Q1, Q2]) {
  usePracticeStore.setState({
    mode: 'chapter',
    subject: '408',
    chapter: '数据结构',
    questions,
    currentIndex: index,
    currentQuestion: questions[index] ?? null,
    results: {},
    isFinished: false,
    flowPhase: 'idle',
    lastSubmitCorrect: null,
    submittingAnswers: new Set(),
    isSubmitting: false,
    timerInterval: null,
  });
}

function renderPage() {
  render(
    <MemoryRouter>
      <PracticePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuthStore.setState({ currentUser: { id: 'u-test', username: 'tester' } as never, isAuthenticated: true });
  mockGetExplanation.mockResolvedValue({ explanation: '', sources: [], rawSources: [], fromCache: false, failed: true });
  mockGetCached.mockResolvedValue(undefined);
});

afterEach(() => cleanup());

describe('PracticePage 自由跳题（科目练习与真题对齐）', () => {
  it('未作答时可点"下一题"：按钮不置灰且切到下一题', () => {
    startChapterAt(0);
    renderPage();

    const nextBtn = screen.getByRole('button', { name: /下一题/ });
    expect((nextBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(usePracticeStore.getState().currentQuestion?.id).toBe(Q2.id);
    expect(usePracticeStore.getState().currentIndex).toBe(1);
  });

  it('末题未作答：显示"查看结果"并完成结算', () => {
    startChapterAt(1);
    renderPage();

    const finishBtn = screen.getByRole('button', { name: /查看结果/ });
    fireEvent.click(finishBtn);

    expect(usePracticeStore.getState().isFinished).toBe(true);
  });

  it('未作答时键盘 D 可跳下一题', () => {
    startChapterAt(0);
    renderPage();

    fireEvent.keyDown(window, { key: 'd' });
    expect(usePracticeStore.getState().currentQuestion?.id).toBe(Q2.id);
  });

  it('未作答时键盘 → 可跳下一题', () => {
    startChapterAt(0);
    renderPage();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(usePracticeStore.getState().currentQuestion?.id).toBe(Q2.id);
  });

  it('末题未作答按 D：经 store 结算（nextQuestion 兜底 finishPractice）', () => {
    startChapterAt(1);
    renderPage();

    fireEvent.keyDown(window, { key: 'd' });
    expect(usePracticeStore.getState().isFinished).toBe(true);
  });
});