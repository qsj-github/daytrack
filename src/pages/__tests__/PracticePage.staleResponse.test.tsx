/**
 * PracticePage 异步响应 × 切题竞态回归测试。
 *
 * 回归背景：解析缓存读取 / AI 解析生成 / 错因基因查询均为异步，await 后直接
 * setAiExplanation/setRecurrenceGenes 无题号守卫——用户在等待期间切题时，迟到的
 * 结果会挂到新题上（q2 面板展示 q1 的解析）。解析面板 showExplanationPanel 在切题时
 * 不重置，AI 生成耗时秒级，触发条件现实中极易满足。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PracticePage } from '@/pages/PracticePage';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { AiExplanation, PracticeQuestion } from '@/types';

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

function wrongResult(q: PracticeQuestion) {
  return { question: q, userAnswer: 'B', isCorrect: false, answeredAt: Date.now() };
}

function startChapterAt(index: number) {
  usePracticeStore.setState({
    mode: 'chapter',
    subject: '408',
    chapter: '数据结构',
    questions: [Q1, Q2],
    currentIndex: index,
    currentQuestion: index === 0 ? Q1 : Q2,
    results: {
      [Q1.id]: wrongResult(Q1),
      [Q2.id]: wrongResult(Q2),
    },
    isFinished: false,
    flowPhase: 'idle',
    lastSubmitCorrect: null,
    submittingAnswers: new Set(),
    isSubmitting: false,
    timerInterval: null,
  });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuthStore.setState({ currentUser: { id: 'u-test', username: 'tester' } as never, isAuthenticated: true });
  mockGetExplanation.mockResolvedValue({ explanation: '', sources: [], rawSources: [], fromCache: false, failed: true });
});

afterEach(() => cleanup());

describe('PracticePage 异步响应与切题竞态', () => {
  it('缓存读取迟到：切题后旧题缓存解析不得显示在新题面板', async () => {
    const d1 = deferred<AiExplanation>();
    mockGetCached.mockImplementation((id: string) => (id === Q1.id ? d1.promise : Promise.resolve(undefined)));

    startChapterAt(0);
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    // Q1 的缓存读取已发起（挂起中），用户立即切到 Q2
    fireEvent.click(screen.getByRole('button', { name: /下一题/ }));
    expect(usePracticeStore.getState().currentQuestion?.id).toBe(Q2.id);

    // Q1 缓存迟到返回：修复前直接 setAiExplanation，Q2 面板展示 Q1 解析
    d1.resolve({
      id: 'exp-Q1',
      questionId: Q1.id,
      explanation: 'Q1 缓存的解析内容',
      knowledgePoint: '',
      sources: [],
      rawSources: [],
      createdAt: Date.now(),
      expiresAt: Date.now() + 86400000,
    });
    await Promise.resolve();

    // 打开解析面板验证内容归属
    fireEvent.click(screen.getByRole('button', { name: /^解析/ }));
    await waitFor(() => {
      expect(screen.getByText('暂无解析内容')).toBeTruthy();
    });
    expect(screen.queryByText(/Q1 缓存的解析内容/)).toBeNull();
  });

  it('AI 生成迟到：生成请求发出后切题，旧题解析不得挂到新题', async () => {
    const d1 = deferred<{ explanation: string; sources: unknown[]; rawSources: unknown[]; fromCache: boolean; failed: boolean }>();
    mockGetCached.mockResolvedValue(undefined);
    mockGetExplanation.mockReturnValue(d1.promise);

    startChapterAt(0);
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    // Q1 已答错：点"解析"触发 AI 生成（挂起中），面板保持展开
    // aiExplanationService 已改为按需动态加载，调用发生在 import 完成后的微任务中
    fireEvent.click(screen.getByRole('button', { name: /^解析/ }));
    await waitFor(() => {
      expect(mockGetExplanation).toHaveBeenCalledTimes(1);
    });

    // 生成期间切到 Q2
    fireEvent.click(screen.getByRole('button', { name: /下一题/ }));
    expect(usePracticeStore.getState().currentQuestion?.id).toBe(Q2.id);

    // Q1 的 AI 解析迟到返回：修复前被写入，随打开的面板直接展示在 Q2 上
    d1.resolve({ explanation: 'Q1 生成的解析内容', sources: [], rawSources: [], fromCache: false, failed: false });
    await waitFor(() => {
      expect(screen.getByText('暂无解析内容')).toBeTruthy();
    });
    expect(screen.queryByText(/Q1 生成的解析内容/)).toBeNull();
  });

  it('未切题：解析正常展示（守卫不误伤）', async () => {
    const d1 = deferred<{ explanation: string; sources: unknown[]; rawSources: unknown[]; fromCache: boolean; failed: boolean }>();
    mockGetCached.mockResolvedValue(undefined);
    mockGetExplanation.mockReturnValue(d1.promise);

    startChapterAt(0);
    render(
      <MemoryRouter>
        <PracticePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^解析/ }));
    d1.resolve({ explanation: 'Q1 生成的解析内容', sources: [], rawSources: [], fromCache: false, failed: false });

    await waitFor(() => {
      // PracticeCard 与解析面板各渲染一处，用 getAllByText 断言存在
      expect(screen.getAllByText(/Q1 生成的解析内容/).length).toBeGreaterThan(0);
    });
  });
});