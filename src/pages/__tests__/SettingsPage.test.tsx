/**
 * SettingsPage 支付下架守卫：账户区块不出现付费/激活相关入口。
 *
 * 背景：支付功能暂不做（src/config/featureFlags.ts ENABLE_PAYMENT 保持 false），
 * 激活码输入、付费状态展示已从设置页移除，防止出现无法完成的支付引导。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from '@/pages/SettingsPage';
import { useAuthStore } from '@/store/useAuthStore';
import type { User } from '@/types';

vi.mock('@/components/DonationDialog', () => ({
  DonationDialog: () => null,
}));

describe('SettingsPage 支付入口隐藏', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      currentUser: null,
      isAuthenticated: false,
      isPaid: false,
      paidUntil: null,
    });
  });

  it('已登录：账户区块无付费/激活入口，公测免费说明保留', () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'alice' } as unknown as User,
      isAuthenticated: true,
    });
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(screen.getByText('alice')).toBeTruthy();
    expect(screen.getByText(/公测进行中/)).toBeTruthy();
    // 支付相关入口全部隐藏
    expect(screen.queryByText(/付费/)).toBeNull();
    expect(screen.queryByText(/激活/)).toBeNull();
    expect(screen.queryByText('刷新状态')).toBeNull();
    expect(screen.queryByText(/免费用户|付费用户/)).toBeNull();
  });

  it('未登录：仅登录表单，无支付相关文案', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(screen.getAllByText('登录').length).toBeGreaterThan(0);
    expect(screen.queryByText(/付费/)).toBeNull();
    expect(screen.queryByText(/激活/)).toBeNull();
  });
});