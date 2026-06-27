import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import { BugFeedbackModal } from '@/components/BugFeedbackModal';
import { api } from '@/services/api';

vi.mock('@/services/api');
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

describe('BugFeedbackModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isOpen=false 时不渲染', () => {
    const { container } = render(<BugFeedbackModal isOpen={false} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('isOpen=true 时渲染标题和 textarea', () => {
    render(<BugFeedbackModal isOpen={true} onClose={() => {}} />);
    expect(screen.getByText('反馈问题')).toBeTruthy();
    expect(screen.getByRole('textbox')).toBeTruthy();
  });

  it('字数不足 30 时提交按钮禁用', () => {
    render(<BugFeedbackModal isOpen={true} onClose={() => {}} />);
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '太短了' } });
    const submitBtn = screen.getByText('提交反馈');
    expect(submitBtn).toBeDisabled();
  });

  it('字数达 30 时提交按钮启用', () => {
    render(<BugFeedbackModal isOpen={true} onClose={() => {}} />);
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'x'.repeat(30) } });
    const submitBtn = screen.getByText('提交反馈');
    expect(submitBtn).not.toBeDisabled();
  });

  it('点击取消按钮调用 onClose', () => {
    const onClose = vi.fn();
    render(<BugFeedbackModal isOpen={true} onClose={onClose} />);
    fireEvent.click(screen.getByText('取消'));
    expect(onClose).toHaveBeenCalled();
  });

  it('点击遮罩调用 onClose', () => {
    const onClose = vi.fn();
    render(<BugFeedbackModal isOpen={true} onClose={onClose} />);
    // Modal 通过 createPortal 渲染到 document.body，需在 body 上查询
    const overlay = document.body.querySelector('.fixed.inset-0');
    fireEvent.click(overlay!);
    expect(onClose).toHaveBeenCalled();
  });

  it('提交成功后 toast 成功 + 调用 onClose', async () => {
    vi.mocked(api.submitFeedback).mockResolvedValueOnce({ id: 1, created_at: '2026-06-28T10:00:00Z' });
    const onClose = vi.fn();
    render(<BugFeedbackModal isOpen={true} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x'.repeat(30) } });
    fireEvent.click(screen.getByText('提交反馈'));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('反馈已提交，感谢');
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('限流 (429) 时 toast 错误，Modal 不关闭', async () => {
    vi.mocked(api.submitFeedback).mockRejectedValueOnce(new Error('提交过于频繁，请1小时后再试'));
    const onClose = vi.fn();
    render(<BugFeedbackModal isOpen={true} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x'.repeat(30) } });
    fireEvent.click(screen.getByText('提交反馈'));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('提交过于频繁，请1小时后再试');
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
