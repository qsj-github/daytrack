/**
 * AdminPanels（用户管理 / 审计日志面板）回归测试。
 * 背景：后端 admin.py 的 users/status/audit-logs 端点此前无任何前端消费；
 * 面板补齐后需覆盖列表渲染、搜索、禁用/启用交互与确认弹窗。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import { AdminUsersPanel, AdminAuditPanel } from '../admin/AdminPanels';
import { api } from '@/services/api';
import type { AdminAuditLogListResponse, AdminUserListResponse } from '@/types';

vi.mock('@/services/api');
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function makeUser(overrides: Partial<AdminUserListResponse['users'][number]> = {}): AdminUserListResponse['users'][number] {
  return {
    id: 2,
    username: 'alice',
    nickname: '爱丽丝',
    is_admin: false,
    is_active: true,
    created_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('AdminUsersPanel 用户管理', () => {
  it('渲染用户列表（用户名/昵称/注册时间/状态）', async () => {
    vi.mocked(api.getAdminUsers).mockResolvedValue({ users: [makeUser()], total: 1 });
    render(<AdminUsersPanel />);

    await waitFor(() => expect(screen.getByText('alice')).toBeInTheDocument());
    expect(screen.getByText(/爱丽丝/)).toBeInTheDocument();
    expect(screen.getByText('正常')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '禁用' })).toBeInTheDocument();
  });

  it('点击禁用带确认弹窗，成功后刷新列表并 toast', async () => {
    vi.mocked(api.getAdminUsers)
      .mockResolvedValueOnce({ users: [makeUser()], total: 1 })
      .mockResolvedValueOnce({ users: [makeUser({ is_active: false })], total: 1 });
    vi.mocked(api.updateUserStatus).mockResolvedValue({ status: 'success' });
    render(<AdminUsersPanel />);

    await screen.findByText('alice');
    fireEvent.click(screen.getByRole('button', { name: '禁用' }));

    await waitFor(() => expect(api.updateUserStatus).toHaveBeenCalledWith(2, false));
    expect(toast.success).toHaveBeenCalledWith('已禁用用户 alice');
    expect(screen.getByText('已禁用')).toBeInTheDocument();
  });

  it('禁用自己（后端 400 detail）时 toast 错误信息', async () => {
    vi.mocked(api.getAdminUsers).mockResolvedValue({
      users: [makeUser({ id: 1, username: 'admin', is_admin: true })],
      total: 1,
    });
    vi.mocked(api.updateUserStatus).mockRejectedValue(new Error('Cannot disable yourself'));
    render(<AdminUsersPanel />);

    await screen.findByText('admin');
    fireEvent.click(screen.getByRole('button', { name: '禁用' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cannot disable yourself'));
  });

  it('搜索关键词触发带 search 参数的查询', async () => {
    vi.mocked(api.getAdminUsers).mockResolvedValue({ users: [], total: 0 });
    render(<AdminUsersPanel />);

    fireEvent.change(screen.getByPlaceholderText('搜索用户名/昵称...'), { target: { value: 'ali' } });
    fireEvent.keyDown(screen.getByPlaceholderText('搜索用户名/昵称...'), { key: 'Enter' });

    await waitFor(() => expect(api.getAdminUsers).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'ali' }),
    ));
  });
});

describe('AdminAuditPanel 审计日志', () => {
  it('渲染日志列表（动作标签/操作者/目标/时间）', async () => {
    const logs: AdminAuditLogListResponse['logs'] = [{
      id: 1,
      admin_username: 'admin',
      action: 'update_user_status',
      target_type: 'user',
      target_id: '2',
      detail: { old_is_active: true, new_is_active: false },
      ip_address: '127.0.0.1',
      created_at: '2026-10-01T08:00:00Z',
    }];
    vi.mocked(api.getAuditLogs).mockResolvedValue({ logs, total: 1 });
    render(<AdminAuditPanel />);

    await waitFor(() => expect(screen.getByText('变更用户状态')).toBeInTheDocument());
    expect(screen.getByText(/admin → user#2/)).toBeInTheDocument();
    // detail JSON 原样展示在折叠块中
    expect(screen.getByText(/new_is_active/)).toBeInTheDocument();
  });

  it('空日志显示空态', async () => {
    vi.mocked(api.getAuditLogs).mockResolvedValue({ logs: [], total: 0 });
    render(<AdminAuditPanel />);
    expect(await screen.findByText('暂无审计日志')).toBeInTheDocument();
  });
});
