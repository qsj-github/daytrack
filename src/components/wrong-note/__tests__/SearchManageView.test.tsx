/**
 * SearchManageView 删除/撤销交互测试
 *
 * 覆盖:
 * - 展开卡片后点击"删除记录" → 调用 store.deleteRecord
 * - 删除成功 → toast 渲染带"撤销"按钮的内容,点击撤销调用 undoDelete 并 dismiss
 * - 删除失败 → toast.error 提示
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { PracticeRecord } from '@/types';

const { mockDeleteRecord, mockUndoDelete, mockToast } = vi.hoisted(() => ({
  mockDeleteRecord: vi.fn(),
  mockUndoDelete: vi.fn(),
  mockToast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock('react-hot-toast', () => ({
  default: mockToast,
  __esModule: true,
}));

vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: Object.assign(
    vi.fn(() => ({ plans: [] })),
    {
      getState: () => ({ deleteRecord: mockDeleteRecord, undoDelete: mockUndoDelete }),
    },
  ),
  deriveMasteryLevel: () => 'learning',
}));

vi.mock('@/data/questions', () => ({
  getQuestionById: (id: string) =>
    id === 'q-1'
      ? {
          id: 'q-1',
          question: '二叉树的前序遍历结果是什么？',
          options: [
            { label: 'A', text: '根左右' },
            { label: 'B', text: '左根右' },
          ],
          answer: 'A',
          subject: '数据结构',
        }
      : null,
}));

import SearchManageView from '../SearchManageView';

const record: PracticeRecord = {
  id: 'rec-001',
  questionId: 'q-1',
  userId: 'u1',
  userAnswer: 'B',
  correctAnswer: 'A',
  isCorrect: false,
  subject: '数据结构',
  source: 'exam',
  answeredAt: 1750000000000,
  reviewedCount: 1,
} as PracticeRecord;

function renderView(): void {
  render(
    <SearchManageView
      allRecords={[record]}
      genesByRecordId={new Map()}
      onStartRedoByIds={vi.fn()}
      onExportJSON={vi.fn()}
      onAskTutor={() => {}}
    />,
  );
}

describe('SearchManageView 删除/撤销', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('展开卡片点删除 → 调用 deleteRecord,toast 撤销按钮触发 undoDelete', async () => {
    mockDeleteRecord.mockResolvedValue(undefined);
    mockUndoDelete.mockResolvedValue(true);
    renderView();

    // 展开卡片(点击题干触发 onToggleExpand)
    fireEvent.click(screen.getByText(/二叉树的前序遍历/));
    // 点击删除按钮
    fireEvent.click(screen.getByText(/删除记录/));

    await waitFor(() => {
      expect(mockDeleteRecord).toHaveBeenCalledWith('rec-001');
    });
    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    // 渲染 toast 内容(JSX render 函数)并点击撤销
    const renderToast = mockToast.mock.calls[0]?.[0] as (
      t: { id: string },
    ) => ReactElement;
    const { getByText } = render(renderToast({ id: 'toast-1' }));
    fireEvent.click(getByText('撤销'));

    await waitFor(() => {
      expect(mockUndoDelete).toHaveBeenCalledTimes(1);
    });
    expect(mockToast.dismiss).toHaveBeenCalledWith('toast-1');
  });

  it('删除失败 → toast.error 提示,不弹撤销', async () => {
    mockDeleteRecord.mockRejectedValue(new Error('db error'));
    renderView();

    fireEvent.click(screen.getByText(/二叉树的前序遍历/));
    fireEvent.click(screen.getByText(/删除记录/));

    await waitFor(() => {
      expect(mockDeleteRecord).toHaveBeenCalledWith('rec-001');
    });
    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith('删除失败，请稍后重试');
    });
    expect(mockToast).toHaveBeenCalledTimes(0);
    expect(mockUndoDelete).not.toHaveBeenCalled();
  });
});
