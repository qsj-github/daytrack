/**
 * WrongRecordCard 组件测试
 *
 * 覆盖:
 * - 基础渲染（题目文本、科目章节、答案显示）
 * - expand/collapse 详情区
 * - 正确答案隐藏/显示
 * - 复习按钮回调
 * - 错误基因标签
 * - 降级处理（题目不存在时显示 ID）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

// Mock ErrorGeneBadge to avoid @/ path alias resolution issues
vi.mock('../ErrorGeneBadge', () => ({
  ErrorGeneBadge: ({ category }: any) => <span data-testid="gene-badge">{category}</span>,
}));

vi.mock('../../store/useWrongNoteStore', () => ({
  useWrongNoteStore: Object.assign(
    (selector: any) => {
      const store = { markAsReviewed: vi.fn() };
      return selector ? selector(store) : store;
    },
    { getState: () => ({ markAsReviewed: vi.fn() }) }
  ),
}));

vi.mock('../../data/questions', () => ({
  getQuestionById: (id: string) => {
    const bank: Record<string, any> = {
      'q-binary-tree': {
        id: 'q-binary-tree',
        question: '二叉树的前序遍历结果是什么？',
        options: [
          { label: 'A', text: '根左右' },
          { label: 'B', text: '左根右' },
          { label: 'C', text: '左右根' },
          { label: 'D', text: '根右左' },
        ],
        answer: 'A',
        explanation: '前序遍历的顺序是根节点、左子树、右子树。',
        subject: '数据结构',
        chapter: '树',
        year: 2021,
        geneCategories: [],
      },
    };
    return bank[id] || null;
  },
}));

import { WrongRecordCard } from '../WrongRecordCard';

const baseRecord = {
  id: 'rec-001',
  questionId: 'q-binary-tree',
  userAnswer: 'B',
  correctAnswer: 'A',
  isCorrect: false,
  answeredAt: '2026-06-01T10:00:00Z',
  reviewedCount: 0,
  subject: '数据结构',
  chapter: '树',
};

function makeRecord(overrides: Partial<typeof baseRecord> = {}) {
  return { ...baseRecord, ...overrides } as any;
}

describe('WrongRecordCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // --- 基础渲染 ---

  it('renders the question text', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText(/二叉树的前序遍历结果是什么/)).toBeTruthy();
  });

  it('renders subject', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText('数据结构')).toBeTruthy();
  });

  it('renders chapter with dot prefix', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText(/· 树/)).toBeTruthy();
  });

  it('shows user answer with strikethrough', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText(/你的答案/)).toBeTruthy();
    expect(screen.getByText('B')).toBeTruthy();
  });

  // --- 正确答案：默认隐藏，点击查看 ---

  it('hides correct answer by default, shows "点击查看" button', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText('点击查看')).toBeTruthy();
    // Correct answer text not in DOM yet
    expect(screen.queryByText((content) => content === 'A' && content.length === 1)).toBeNull();
  });

  it('reveals correct answer when "点击查看" is clicked', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    fireEvent.click(screen.getByText('点击查看'));
    // Now the correct answer badge should appear (green styled span with text "A")
    // The "A" text appears in the answer badge area
    expect(screen.getByText('A')).toBeTruthy();
  });

  // --- 待复习标签 ---

  it('shows "待复习" badge when review is overdue', () => {
    const record = makeRecord({ nextReviewAt: '2020-01-01T00:00:00Z' } as any);
    render(<WrongRecordCard record={record} />);
    expect(screen.getByText('待复习')).toBeTruthy();
  });

  // --- Expand / Collapse ---

  it('does not show detail section initially', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.queryByText(/答题时间/)).toBeNull();
  });

  it('expands detail section on chevron click', () => {
    const record = makeRecord({ reviewedCount: 3 });
    render(<WrongRecordCard record={record} />);

    // The chevron button is the first button in the right action column
    const buttons = screen.getAllByRole('button');
    // Find the chevron (first button in the flex-col action area)
    // It's the button that toggles expand - the one with ChevronDown icon
    const chevronBtn = buttons.find((btn) => {
      const svg = btn.querySelector('svg');
      return svg?.classList.contains('lucide-chevron-down') || svg?.classList.contains('lucide-chevron-up');
    });
    expect(chevronBtn).toBeTruthy();
    fireEvent.click(chevronBtn!);

    expect(screen.getByText(/答题时间/)).toBeTruthy();
    expect(screen.getByText(/已复习 3 次/)).toBeTruthy();
  });

  it('collapses detail section on second click', () => {
    const record = makeRecord({ reviewedCount: 2 });
    render(<WrongRecordCard record={record} />);

    const buttons = screen.getAllByRole('button');
    const chevronBtn = buttons.find((btn) => {
      const svg = btn.querySelector('svg');
      return svg?.classList.contains('lucide-chevron-down') || svg?.classList.contains('lucide-chevron-up');
    });

    // Expand
    fireEvent.click(chevronBtn!);
    expect(screen.getByText(/已复习 2 次/)).toBeTruthy();

    // Collapse — re-query the chevron (now shows ChevronUp)
    const buttons2 = screen.getAllByRole('button');
    const chevronBtn2 = buttons2.find((btn) => {
      const svg = btn.querySelector('svg');
      return svg?.classList.contains('lucide-chevron-down') || svg?.classList.contains('lucide-chevron-up');
    });
    fireEvent.click(chevronBtn2!);
    expect(screen.queryByText(/已复习 2 次/)).toBeNull();
  });

  // --- 复习按钮 ---

  it('calls onReview when review button is clicked', () => {
    const onReview = vi.fn();
    render(<WrongRecordCard record={makeRecord()} onReview={onReview} />);

    const buttons = screen.getAllByRole('button');
    // The review button has title="标记已复习"
    const reviewBtn = buttons.find((btn) => btn.getAttribute('title') === '标记已复习');
    expect(reviewBtn).toBeTruthy();
    fireEvent.click(reviewBtn!);

    expect(onReview).toHaveBeenCalledWith('rec-001');
  });

  // --- 错误基因标签 ---

  it('renders error gene badges when genes are provided', () => {
    const genes = [
      { id: 'g1', category: 'concept-forgotten' },
      { id: 'g2', category: 'careless' },
    ];
    render(<WrongRecordCard record={makeRecord()} genes={genes} />);
    const badges = screen.getAllByTestId('gene-badge');
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveTextContent('concept-forgotten');
    expect(badges[1]).toHaveTextContent('careless');
  });

  // --- 降级 ---

  it('renders gracefully when question is not found in question bank', () => {
    const record = makeRecord({ questionId: 'nonexistent-id' });
    render(<WrongRecordCard record={record} />);
    expect(screen.getByText(/题目 ID: nonexistent-id/)).toBeTruthy();
  });
});
