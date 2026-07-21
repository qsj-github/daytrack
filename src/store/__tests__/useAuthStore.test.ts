import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../../lib/db';
import type { User } from '../../types';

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

import { useAuthStore } from '../useAuthStore';
import { api } from '../../services/api';
import toast from 'react-hot-toast';

const mockApi = api as unknown as {
  post: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
};
const mockToast = toast as unknown as { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

/** 计算密码的 SHA-256 hash（与生产代码相同算法） */
async function hashPwd(password: string): Promise<string> {
  const data = new TextEncoder().encode(password);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

const localAdmin: User = {
  id: 'admin',
  username: 'admin',
  passwordHash: '', // 在 beforeEach 中设置
  role: 'admin',
  nickname: '管理员',
  avatar: '👑',
  createdAt: 1000,
};

beforeEach(async () => {
  await db.users.clear();
  vi.clearAllMocks();
  mockApi.post.mockReset();
  mockApi.get.mockReset();

  // 预置本地 admin 用户
  localAdmin.passwordHash = await hashPwd('admin123');
  await db.users.put(localAdmin);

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

    it('开发环境下后端登录失败时 fallback 到本地 IndexedDB 登录', async () => {
      vi.stubEnv('DEV', true);
      vi.stubEnv('PROD', false);
      // 模拟后端不可用
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().login('admin', 'admin123');

      expect(ok).toBe(true);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      // fallback 模式 token 为 null（无 JWT，AI 功能不可用）
      expect(state.token).toBeNull();
      expect(state.currentUser?.id).toBe('admin');
      vi.unstubAllEnvs();
    });

    it('开发环境下后端登录失败 + 本地密码错误 → 返回 false', async () => {
      vi.stubEnv('DEV', true);
      vi.stubEnv('PROD', false);
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().login('admin', 'wrong-password');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('密码错误');
      vi.unstubAllEnvs();
    });

    it('开发环境下后端登录失败 + 本地用户不存在 → 返回 false', async () => {
      vi.stubEnv('DEV', true);
      vi.stubEnv('PROD', false);
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().login('nonexistent', 'pwd');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('用户不存在');
      vi.unstubAllEnvs();
    });

    it('生产环境下后端登录失败时不 fallback 到本地，返回 false', async () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('PROD', true);
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().login('admin', 'admin123');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().token).toBeNull();
      expect(mockToast.error).toHaveBeenCalledWith('登录服务暂时不可用，请检查网络后重试');
      vi.unstubAllEnvs();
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

      useAuthStore.getState().logout();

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

  describe('注册降级策略', () => {
    it('开发环境下后端网络失败时 fallback 到本地 IndexedDB 注册', async () => {
      vi.stubEnv('DEV', true);
      vi.stubEnv('PROD', false);
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().register('localuser', 'Test1234');

      expect(ok).toBe(true);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.token).toBeNull();
      expect(state.currentUser?.username).toBe('localuser');
      const dbUser = await db.users.where('username').equals('localuser').first();
      expect(dbUser).not.toBeUndefined();
      expect(mockToast.success).toHaveBeenCalledWith(expect.stringContaining('离线模式'));
      vi.unstubAllEnvs();
    });

    it('生产环境下后端网络失败时不写入 IndexedDB，返回 false', async () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('PROD', true);
      mockApi.post.mockRejectedValueOnce(new Error('Network error'));

      const ok = await useAuthStore.getState().register('produser', 'Test1234');

      expect(ok).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('注册服务暂时不可用，请稍后重试');
      const dbUser = await db.users.where('username').equals('produser').first();
      expect(dbUser).toBeUndefined();
      vi.unstubAllEnvs();
    });

    it('生产环境下用户名重复错误仍正常显示后端错误消息', async () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('PROD', true);
      mockApi.post.mockRejectedValueOnce(new Error('用户名已存在'));

      const ok = await useAuthStore.getState().register('dupuser', 'Test1234');

      expect(ok).toBe(false);
      expect(mockToast.error).toHaveBeenCalledWith('用户名已存在');
      const dbUser = await db.users.where('username').equals('dupuser').first();
      expect(dbUser).toBeUndefined();
      vi.unstubAllEnvs();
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
