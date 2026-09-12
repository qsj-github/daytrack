/**
 * WrongRecordCard 组件测试
 *
 * 覆盖:
 * - 基础渲染（题目文本）
 * - 掌握等级标签
 * - 错误基因标签
 * - 点击展开/收起详情（你的答案、正确答案）
 * - 降级处理（题目不存在时显示 questionId）
 * - 删除按钮
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { PracticeRecord } from '@/types';

const FIXED_NOW = new Date('2026-06-15T12:00:00Z').getTime();
const DAY = 86400000;

vi.mock('../../data/questions', () => ({
  getQuestionById: (id: string) => {
    const bank: Record<string, unknown> = {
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
      },
    };
    return bank[id] || null;
  },
}));

import WrongRecordCard from '../WrongRecordCard';

function makeRecord(overrides: Partial<PracticeRecord> = {}): PracticeRecord {
  return {
    id: 'rec-001',
    questionId: 'q-binary-tree',
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    answeredAt: FIXED_NOW - 5 * DAY,
    reviewedCount: 1,
    subject: '数据结构',
    ...overrides,
  } as PracticeRecord;
}

describe('WrongRecordCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // --- 基础渲染 ---

  it('renders the question text', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText(/二叉树的前序遍历结果是什么/)).toBeTruthy();
  });

  // --- 掌握等级标签 ---

  it('renders mastery level tag (default: learning)', () => {
    render(<WrongRecordCard record={makeRecord()} />);
    expect(screen.getByText(/学习中/)).toBeTruthy();
  });

  it('renders struggling mastery tag', () => {
    render(<WrongRecordCard record={makeRecord()} masteryLevel="struggling" />);
    expect(screen.getByText(/吃力/)).toBeTruthy();
  });

  it('renders mastered mastery tag', () => {
    render(<WrongRecordCard record={makeRecord()} masteryLevel="mastered" />);
    expect(screen.getByText(/已掌握/)).toBeTruthy();
  });

  // --- 错误基因 ---

  it('renders error gene pills with Chinese labels', () => {
    render(<WrongRecordCard record={makeRecord()} errorGenes={['concept-forgotten', 'careless']} />);
    expect(screen.getByText('概念遗忘')).toBeTruthy();
    expect(screen.getByText('粗心大意')).toBeTruthy();
  });

  it('does not render error gene pills when empty', () => {
    render(<WrongRecordCard record={makeRecord()} errorGenes={[]} />);
    expect(screen.queryByText('概念遗忘')).toBeNull();
    expect(screen.queryByText('粗心大意')).toBeNull();
  });

  // --- 详情展开/收起 (controlled) ---

  it('does not show detail section when isExpanded=false', () => {
    const { container } = render(<WrongRecordCard record={makeRecord()} isExpanded={false} />);
    // Detail section should have height 0
    const detailDiv = container.querySelector('[style*="height: 0"]');
    expect(detailDiv).toBeTruthy();
  });

  it('shows detail section when isExpanded=true', () => {
    render(<WrongRecordCard record={makeRecord()} isExpanded={true} />);
    expect(screen.getByText(/你的答案/)).toBeTruthy();
    expect(screen.getByText(/正确答案/)).toBeTruthy();
  });

  it('shows explanation in detail section when expanded', () => {
    render(<WrongRecordCard record={makeRecord()} isExpanded={true} />);
    expect(screen.getByText(/前序遍历的顺序是根节点/)).toBeTruthy();
  });

  it('calls onToggleExpand when card header is clicked', () => {
    const onToggle = vi.fn();
    render(<WrongRecordCard record={makeRecord()} onToggleExpand={onToggle} />);
    const questionText = screen.getByText(/二叉树的前序遍历结果是什么/);
    fireEvent.click(questionText);
    expect(onToggle).toHaveBeenCalled();
  });

  // --- 降级 ---

  it('renders questionId when question is not found', () => {
    const record = makeRecord({ questionId: 'nonexistent-id' });
    render(<WrongRecordCard record={record} />);
    expect(screen.getByText('nonexistent-id')).toBeTruthy();
  });

  // --- 删除按钮 ---

  it('shows delete button when onDelete is provided', () => {
    const onDelete = vi.fn();
    render(<WrongRecordCard record={makeRecord()} onDelete={onDelete} isExpanded={true} />);
    expect(screen.getByText(/删除记录/)).toBeTruthy();
  });

  it('calls onDelete when delete button is clicked', () => {
    const onDelete = vi.fn();
    render(<WrongRecordCard record={makeRecord()} onDelete={onDelete} isExpanded={true} />);
    fireEvent.click(screen.getByText(/删除记录/));
    expect(onDelete).toHaveBeenCalled();
  });
});
