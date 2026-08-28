import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/services/api';
import type { User } from '@/types';
import type * as ReactRouterDom from 'react-router-dom';

vi.mock('@/services/api');
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouterDom>();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('非 admin 用户显示权限不足', () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'user', role: 'user' } as unknown as User,
    });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );
    expect(screen.getByText('权限不足')).toBeTruthy();
  });

  it('admin 用户显示反馈管理标题', () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'admin', role: 'admin' } as unknown as User,
    });
    vi.mocked(api.getFeedbacks).mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );
    expect(screen.getByText(/反馈管理/)).toBeTruthy();
  });

  it('显示反馈列表', async () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'admin', role: 'admin' } as unknown as User,
    });
    vi.mocked(api.getFeedbacks).mockResolvedValueOnce({
      items: [
        {
          id: 1,
          user_id: 2,
          username: 'alice',
          content: '做题时点击选项没反应',
          created_at: '2026-06-28T10:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('做题时点击选项没反应')).toBeTruthy();
      expect(screen.getByText('alice')).toBeTruthy();
    });
  });

  it('空反馈显示空态', async () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'admin', role: 'admin' } as unknown as User,
    });
    vi.mocked(api.getFeedbacks).mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('暂无反馈')).toBeTruthy();
    });
  });

  it('时间范围切换触发新请求', async () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'admin', role: 'admin' } as unknown as User,
    });
    vi.mocked(api.getFeedbacks)
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 })
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(api.getFeedbacks).toHaveBeenCalledWith({ range: '7d' });
    });
    fireEvent.click(screen.getByText('今天'));
    await waitFor(() => {
      expect(api.getFeedbacks).toHaveBeenCalledWith({ range: 'today' });
    });
  });
});
