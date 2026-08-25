import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DonationDialog } from '@/components/DonationDialog';

describe('DonationDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('open=false 时不渲染', () => {
    const { container } = render(<DonationDialog open={false} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('open=true 时渲染标题和 dialog', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    expect(screen.getByText('支持项目')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('默认展示微信收款码', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    const img = screen.getByAltText('微信收款码');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe('/donate/wechat.jpg');
  });

  it('点击支付宝按钮后展示支付宝收款码', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    fireEvent.click(screen.getByText('支付宝'));
    const img = screen.getByAltText('支付宝收款码');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe('/donate/alipay.jpg');
  });

  it('图片 onError 后显示降级文案', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    const img = screen.getByAltText('微信收款码');
    fireEvent.error(img);
    expect(screen.getByText('收款码加载失败，请稍后再试')).toBeTruthy();
    expect(screen.queryByAltText('微信收款码')).toBeNull();
  });

  it('点击遮罩调用 onClose', () => {
    const onClose = vi.fn();
    render(<DonationDialog open={true} onClose={onClose} />);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalled();
  });

  it('点击关闭按钮调用 onClose', () => {
    const onClose = vi.fn();
    render(<DonationDialog open={true} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onClose).toHaveBeenCalled();
  });
});