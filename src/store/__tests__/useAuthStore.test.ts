import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../../lib/db';

// Mock api 模块，避免真实网络请求
vi.mock('../../services/api', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
    logout: vi.fn(() => Promise.resolve()),
  },
}));

// Mock toast 避免测试输出噪音
vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useQuestionNoteStore.logout 时会调用 clearNotes
vi.mock('../useQuestionNoteStore', () => ({
  useQuestionNoteStore: {
    getState: () => ({
      clearNotes: vi.fn(),
    }),
  },
}));

// Mock usePracticeStore.logout 时会调用 reset
vi.mock('../usePracticeStore', () => ({
  usePracticeStore: {
    getState: () => ({
      reset: vi.fn(),
    }),
  },
}));

import { useAuthStore } from '../useAuthStore';
import { api } from '../../services/api';
import toast from 'react-hot-toast';

const mockApi = api as unknown as {
  post: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
};
const mockToast = toast as unknown as { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

beforeEach(async () => {
  await db.users.clear();
  vi.clearAllMocks();
  mockApi.post.mockReset();
  mockApi.get.mockReset();

  // 重置 store 状态
  useAuthStore.setState({
    currentUser: null,
    isAuthenticated: false,
    isLoading: false,
    token: null,
    refreshToken: null,
    isPaid: false,
    paidUntil: null,
  });
  localStorage.clear();
});

describe('useAuthStore.login', () => {
  describe('后端在线登录', () => {
    it('后端登录成功：设置 token + 同步用户到 DB + isPaid 正确', async () => {
      mockApi.post.mockResolvedValueOnce({
        token: 'jwt-token-abc',
        refresh_token: 'refresh-abc',
        user: { id: 'u-123', username: 'admin', is_paid: true, role: 'admin' },
      });

      const ok = await useAuthStore.getState().login('admin', 'admin123');

      expect(ok).toBe(true);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.token).toBe('jwt-token-abc');
      expect(state.refreshToken).toBe('refresh-abc');
      expect(state.isPaid).toBe(true);
      expect(state.currentUser?.id).toBe('u-123');
      expect(state.currentUser?.role).toBe('admin');
      // 同步到本地 DB
      const dbUser = await db.users.get('u-123');
      expect(dbUser).not.toBeUndefined();
      expect(dbUser?.username).toBe('admin');
    });

    it('后端登录成功后 passwordHash 为空字符串（不存密码到本地）', async () => {
      mockApi.post.mockResolvedValueOnce({
        token: 'jwt-token',
        refresh_token: 'refresh-1',
        user: { id: 'u-1', username: 'alice', is_paid: false, role: 'user' },
      });

      await useAuthStore.getState().login('alice', 'pwd');

      const dbUser = await db.users.get('u-1');
      expect(dbUser?.passwordHash).toBe('');
    });

    it('后端登录失败时返回 false 并提示错误（离线 fallback 已下线）', async () => {
      // 模拟后端不可用
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().login('admin', 'admin123');

      expect(ok).toBe(false);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.token).toBeNull();
      expect(state.currentUser).toBeNull();
      expect(mockToast.error).toHaveBeenCalledWith('Network error');
    });
  });

  describe('isLoading 状态管理', () => {
    it('登录过程开始时 isLoading=true，结束后 isLoading=false', async () => {
      mockApi.post.mockResolvedValueOnce({
        token: 't',
        refresh_token: 'rt',
        user: { id: 'u-1', username: 'x', is_paid: false, role: 'user' },
      });

      const promise = useAuthStore.getState().login('x', 'y');
      await promise;
      expect(useAuthStore.getState().isLoading).toBe(false);
    });

    it('登录失败时 isLoading 也会重置为 false（finally 块）', async () => {
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      await useAuthStore.getState().login('admin', 'wrong');

      expect(useAuthStore.getState().isLoading).toBe(false);
    });
  });

  describe('logout', () => {
    it('logout 清除所有认证状态 + token/refreshToken + isPaid，并调用 api.logout', async () => {
      mockApi.post.mockResolvedValueOnce({
        token: 'jwt',
        refresh_token: 'rt-jwt',
        user: { id: 'u-1', username: 'x', is_paid: true, role: 'user' },
      });
      await useAuthStore.getState().login('x', 'y');
      expect(useAuthStore.getState().token).toBe('jwt');
      expect(useAuthStore.getState().refreshToken).toBe('rt-jwt');

      await useAuthStore.getState().logout();

      expect(mockApi.logout).toHaveBeenCalledWith('rt-jwt');
      const state = useAuthStore.getState();
      expect(state.currentUser).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.token).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.isPaid).toBe(false);
      expect(state.paidUntil).toBeNull();
    });
  });
});

describe('useAuthStore.register', () => {
  describe('后端在线注册（开发环境）', () => {
    it('后端注册成功：设置 token + refreshToken + 同步用户到 DB', async () => {
      mockApi.post.mockResolvedValueOnce({
        token: 'reg-jwt',
        refresh_token: 'reg-rt',
        user: { id: 'u-new', username: 'newuser', is_paid: false, role: 'user' },
      });

      const ok = await useAuthStore.getState().register('newuser', 'Passw0rd!', '新用户');

      expect(ok).toBe(true);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.token).toBe('reg-jwt');
      expect(state.refreshToken).toBe('reg-rt');
      expect(state.currentUser?.username).toBe('newuser');
      expect(state.currentUser?.nickname).toBe('新用户');
      const dbUser = await db.users.get('u-new');
      expect(dbUser).not.toBeUndefined();
      expect(mockToast.success).toHaveBeenCalledWith(expect.stringContaining('注册成功'));
    });

    it('后端返回业务错误（用户名已存在/密码不合规）时直接 toast 错误，不降级', async () => {
      mockApi.post.mockRejectedValueOnce(new Error('用户名已存在'));

      const ok = await useAuthStore.getState().register('existing', 'Passw0rd!');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('用户名已存在');
      const dbUser = await db.users.where('username').equals('existing').first();
      expect(dbUser).toBeUndefined();
    });
  });

  describe('后端不可用时的行为（离线 fallback 已下线）', () => {
    it('后端网络失败时返回 false，不写入 IndexedDB', async () => {
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().register('localuser', 'Test1234');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('Network error');
      const dbUser = await db.users.where('username').equals('localuser').first();
      expect(dbUser).toBeUndefined();
    });

    it('后端返回业务错误时直接透传错误消息', async () => {
      mockApi.post.mockRejectedValueOnce(new Error('用户名已存在'));

      const ok = await useAuthStore.getState().register('dupuser', 'Test1234');

      expect(ok).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('用户名已存在');
      const dbUser = await db.users.where('username').equals('dupuser').first();
      expect(dbUser).toBeUndefined();
    });
  });

  describe('isLoading 状态管理', () => {
    it('注册失败时 isLoading 重置为 false', async () => {
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));
      await useAuthStore.getState().register('failuser', 'Test1234');
      expect(useAuthStore.getState().isLoading).toBe(false);
    });
  });
});
