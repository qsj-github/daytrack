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

  it('admin 用户显示管理后台标题与反馈/错误上报 tab', () => {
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
    expect(screen.getByText(/管理后台/)).toBeTruthy();
    expect(screen.getByText('用户反馈')).toBeTruthy();
    expect(screen.getByText('错误上报')).toBeTruthy();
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

  it('切换错误上报 tab → 拉取错误列表并渲染卡片', async () => {
    useAuthStore.setState({
      currentUser: { id: '1', username: 'admin', role: 'admin' } as unknown as User,
    });
    vi.mocked(api.getFeedbacks).mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    vi.mocked(api.getErrorReports).mockResolvedValueOnce({
      items: [
        {
          id: 1,
          user_id: 2,
          username: 'alice',
          kind: 'errorboundary',
          message: 'TypeError: x is undefined',
          stack: 'at foo (bar.tsx:1:1)',
          page_url: 'http://localhost:5173/home',
          user_agent: 'test-agent',
          app_version: '0.1.0',
          created_at: '2026-08-31T10:00:00Z',
        },
        {
          id: 2,
          user_id: null,
          username: null,
          kind: 'server-error',
          message: 'GET /api/sync/pull: RuntimeError: boom',
          stack: 'Traceback (most recent call last): ...',
          page_url: 'http://localhost:3001/api/sync/pull',
          user_agent: 'test-agent',
          app_version: null,
          created_at: '2026-08-31T11:00:00Z',
        },
      ],
      total: 2,
      page: 1,
      pageSize: 20,
    });
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('错误上报'));

    await waitFor(() => {
      expect(api.getErrorReports).toHaveBeenCalledWith({ range: '7d' });
    });
    // 卡片:message + kind 标签 + 版本 + 归因用户 + 可折叠堆栈入口
    expect(await screen.findByText('TypeError: x is undefined')).toBeTruthy();
    expect(screen.getByText('渲染崩溃')).toBeTruthy();
    expect(screen.getByText('v0.1.0')).toBeTruthy();
    expect(screen.getByText(/alice/)).toBeTruthy();
    // 服务端异常卡片：kind 标签 + 无版本 + 匿名归因
    expect(screen.getByText('服务端异常')).toBeTruthy();
    expect(screen.getByText(/GET \/api\/sync\/pull/)).toBeTruthy();
    expect(screen.getByText(/匿名/)).toBeTruthy();
    // 两张卡片各有折叠入口，全部展开后断言首张卡片堆栈可见
    screen.getAllByText('展开堆栈').forEach((btn) => fireEvent.click(btn));
    expect(screen.getByText(/at foo \(bar\.tsx:1:1\)/)).toBeTruthy();
  });
});
