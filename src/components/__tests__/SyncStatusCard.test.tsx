import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import toast from 'react-hot-toast';
import { SyncStatusCard } from '@/components/SyncStatusCard';
import { useAuthStore } from '@/store/useAuthStore';
import type { User } from '@/types';

const {
  mockGetSyncStats, mockRetryFailedSync, mockFlushPendingSync,
  mockPull, mockGetLastPullAt, mockMockExamSync,
  mockGetEntitySyncStats, mockFlushPendingEntities, mockPullEntities,
} = vi.hoisted(() => ({
  mockGetSyncStats: vi.fn(),
  mockRetryFailedSync: vi.fn(),
  mockFlushPendingSync: vi.fn(),
  mockPull: vi.fn(),
  mockGetLastPullAt: vi.fn(),
  mockMockExamSync: vi.fn(),
  mockGetEntitySyncStats: vi.fn(),
  mockFlushPendingEntities: vi.fn(),
  mockPullEntities: vi.fn(),
}));

vi.mock('@/services/sync/practiceSync', () => ({
  getSyncStats: mockGetSyncStats,
  retryFailedSync: mockRetryFailedSync,
  flushPendingSync: mockFlushPendingSync,
}));
vi.mock('@/services/sync/practicePull', () => ({
  getLastPullAt: mockGetLastPullAt,
  pullPracticeRecords: mockPull,
}));
vi.mock('@/services/sync/entitySync', () => ({
  getEntitySyncStats: mockGetEntitySyncStats,
  flushPendingEntities: mockFlushPendingEntities,
  pullEntities: mockPullEntities,
}));
vi.mock('@/services/mockExamResultService', () => ({
  syncMockExamResultsInBackground: mockMockExamSync,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function login(): void {
  useAuthStore.setState({
    isAuthenticated: true,
    currentUser: { id: 'u1' } as unknown as User,
  });
}

describe('SyncStatusCard 数据新鲜度', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    login();
    mockGetSyncStats.mockResolvedValue({ pending: 0, failed: 0 });
    mockGetEntitySyncStats.mockResolvedValue({ pending: 0, failed: 0 });
    mockGetLastPullAt.mockReturnValue(null);
    mockRetryFailedSync.mockResolvedValue(undefined);
    mockFlushPendingSync.mockResolvedValue({ synced: 0, failed: 0 });
    mockFlushPendingEntities.mockResolvedValue({ synced: 0, failed: 0 });
    mockPull.mockResolvedValue(0);
    mockPullEntities.mockResolvedValue(0);
    mockMockExamSync.mockResolvedValue(0);
  });

  it('未登录时不渲染', () => {
    useAuthStore.setState({ isAuthenticated: false, currentUser: null });
    const { container } = render(<SyncStatusCard />);
    expect(container.firstChild).toBeNull();
  });

  it('从未同步时显示「尚未同步」，展示 pending/failed 计数', async () => {
    mockGetSyncStats.mockResolvedValue({ pending: 3, failed: 1 });
    const { container } = render(<SyncStatusCard />);

    await waitFor(() => expect(container.textContent).toContain('3 条练习记录待同步'));
    expect(container.textContent).toContain('尚未同步');
    expect(container.textContent).toContain('1 条记录同步失败');
  });

  it('实体（计划/笔记/标记）pending/failed 独立展示', async () => {
    mockGetEntitySyncStats.mockResolvedValue({ pending: 2, failed: 1 });
    const { container } = render(<SyncStatusCard />);

    await waitFor(() => expect(container.textContent).toContain('2 项学习数据待同步'));
    expect(container.textContent).toContain('1 项学习数据同步失败');
    expect(container.textContent).toContain('计划/笔记/标记');
  });

  it('有拉取记录时显示相对时间', async () => {
    mockGetLastPullAt.mockReturnValue(Date.now() - 2 * 3600_000);
    const { container } = render(<SyncStatusCard />);
    await act(async () => {}); // 等待 getSyncStats().then(setStats) 落定
    expect(container.textContent).toContain('2 小时前');
  });

  it('无待同步项时不显示 pending/failed 行', async () => {
    const { container } = render(<SyncStatusCard />);
    await act(async () => {}); // 等待 getSyncStats().then(setStats) 落定
    expect(container.textContent).toContain('上次云端同步');
    expect(container.textContent).not.toContain('待同步');
    expect(container.textContent).not.toContain('同步失败');
  });

  it('点击「立即同步」按序执行：失败重试 → 冲刷记录 → 冲刷实体 → 强制拉取记录 → 强制拉取实体 → 模考成绩同步', async () => {
    const calls: string[] = [];
    mockRetryFailedSync.mockImplementation(async () => { calls.push('retry'); });
    mockFlushPendingSync.mockImplementation(async () => { calls.push('flush'); return { synced: 0, failed: 0 }; });
    mockFlushPendingEntities.mockImplementation(async () => { calls.push('entityFlush'); return { synced: 0, failed: 0 }; });
    mockPull.mockImplementation(async () => { calls.push('pull'); return 2; });
    mockPullEntities.mockImplementation(async () => { calls.push('entityPull'); return 1; });
    mockMockExamSync.mockImplementation(async () => { calls.push('mockExam'); return 0; });

    render(<SyncStatusCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '立即同步' }));
    });

    expect(calls).toEqual(['retry', 'flush', 'entityFlush', 'pull', 'entityPull', 'mockExam']);
    expect(mockPull).toHaveBeenCalledWith({ force: true });
    expect(mockPullEntities).toHaveBeenCalledWith({ force: true });
    expect(mockMockExamSync).toHaveBeenCalledWith({ force: true });
    expect(toast.success).toHaveBeenCalledWith('同步完成');
  });

  it('练习记录拉取未完成（返回 null）时如实提示', async () => {
    mockPull.mockResolvedValue(null);
    render(<SyncStatusCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '立即同步' }));
    });

    expect(toast.success).toHaveBeenCalledWith('同步未完成，请稍后重试');
  });

  it('实体拉取未完成（返回 null）时如实提示', async () => {
    mockPullEntities.mockResolvedValue(null);
    render(<SyncStatusCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '立即同步' }));
    });

    expect(toast.success).toHaveBeenCalledWith('同步未完成，请稍后重试');
  });

  it('同步过程抛异常时提示失败', async () => {
    mockFlushPendingSync.mockRejectedValue(new Error('network'));
    render(<SyncStatusCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '立即同步' }));
    });

    expect(toast.error).toHaveBeenCalledWith('同步失败，请稍后再试');
  });
});
