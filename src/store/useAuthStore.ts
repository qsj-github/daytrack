import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db } from '../lib/db';
import { type User, type UserRole, type UserProfile } from '../types';
import { api, type LoginResult, type PaymentStatus } from '../services/api';
import { getStoredAuth, AUTH_STORAGE_CHANGED_EVENT } from '../services/authStorage';
import { useQuestionNoteStore } from './useQuestionNoteStore';
import { usePracticeStore } from './usePracticeStore';
import toast from 'react-hot-toast';

// 本地离线登录（含 IndexedDB 密码哈希校验、seedAdmin）已下线，统一走后端在线鉴权。

interface AuthState {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  token: string | null;
  refreshToken: string | null;
  isPaid: boolean;
  paidUntil: string | null;

  seedAdmin: () => Promise<void>;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, nickname?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  checkPaymentStatus: () => Promise<void>;
  syncLogin: (username: string, password: string) => Promise<boolean>;
  syncRegister: (username: string, password: string) => Promise<boolean>;
  updateProfile: (profile: Partial<UserProfile>) => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      isAuthenticated: false,
      isLoading: false,
      token: null,
      refreshToken: null,
      isPaid: false,
      paidUntil: null,

      seedAdmin: async () => {
        // 本地离线登录已下线：不再向 IndexedDB 写入管理员账户与密码哈希。
      },

      login: async (username, password) => {
        set({ isLoading: true });
        try {
          const data = await api.post<LoginResult>('/api/auth/login', { username, password });
          const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
          const localUser: User = {
            id: String(data.user.id),
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: data.user.username,
            avatar: avatars[Math.floor(Math.random() * avatars.length)] ?? '',
            createdAt: Date.now(),
          };
          // 本地缓存写入失败不应吞掉已成功的后端认证（否则走 catch 报"登录失败"）
          try {
            await db.users.put(localUser);
          } catch {
            // IndexedDB 不可用/配额满时忽略，登录态以后端返回为准
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
            refreshToken: data.refresh_token,
            isPaid: data.user.is_paid,
          });
          toast.success(`欢迎回来，${localUser.nickname}！`);
          return true;
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '登录失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      register: async (username, password, nickname) => {
        set({ isLoading: true });
        try {
          const data = await api.post<LoginResult>('/api/auth/register', { username, password });
          const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
          const localUser: User = {
            id: String(data.user.id),
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: nickname || data.user.username,
            avatar: avatars[Math.floor(Math.random() * avatars.length)] ?? '',
            createdAt: Date.now(),
          };
          // 本地缓存写入失败不应吞掉已成功的后端认证（否则走 catch 报"注册失败"）
          try {
            await db.users.put(localUser);
          } catch {
            // IndexedDB 不可用/配额满时忽略，登录态以后端返回为准
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
            refreshToken: data.refresh_token,
            isPaid: data.user.is_paid,
          });
          toast.success(`注册成功，欢迎你，${localUser.nickname}！`);
          return true;
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '注册失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      logout: async () => {
        const { refreshToken } = get();
        // 先清除本地状态，确保 UI 立即响应（即使服务器吊销失败也不阻塞登出）
        set({
          currentUser: null,
          isAuthenticated: false,
          token: null,
          refreshToken: null,
          isPaid: false,
          paidUntil: null,
        });
        usePracticeStore.getState().reset();
        useQuestionNoteStore.getState().clearNotes();
        toast.success('已退出登录');
        // 等待服务器吊销 refresh token，失败不阻塞登出流程
        if (refreshToken) {
          try {
            await api.logout(refreshToken);
          } catch {
            // 服务器吊销失败不影响本地登出
          }
        }
      },

      checkPaymentStatus: async () => {
        try {
          const data = await api.get<PaymentStatus>('/api/payment/status');
          set({ isPaid: data.is_paid, paidUntil: data.paid_until });
        } catch {
          // 后端不可用时保持离线状态，token刷新失败时不重置登录态
        }
      },

      syncLogin: async (username, password) => {
        set({ isLoading: true });
        try {
          const data = await api.post<LoginResult>('/api/auth/login', { username, password });
          const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
          const localUser: User = {
            id: String(data.user.id),
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: data.user.username,
            avatar: avatars[Math.floor(Math.random() * avatars.length)] ?? '',
            createdAt: Date.now(),
          };
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
            refreshToken: data.refresh_token,
            isPaid: data.user.is_paid,
          });
          toast.success('登录成功！');
          return true;
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '登录失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      syncRegister: async (username, password) => {
        set({ isLoading: true });
        try {
          const data = await api.post<LoginResult>('/api/auth/register', { username, password });
          const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
          const localUser: User = {
            id: String(data.user.id),
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: data.user.username,
            avatar: avatars[Math.floor(Math.random() * avatars.length)] ?? '',
            createdAt: Date.now(),
          };
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
            refreshToken: data.refresh_token,
            isPaid: data.user.is_paid,
          });
          toast.success('注册成功！');
          return true;
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '注册失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      updateProfile: async (profile) => {
        const { currentUser } = get();
        if (!currentUser) return;
        const updated: User = {
          ...currentUser,
          profile: { ...currentUser.profile, ...profile },
        };
        await db.users.update(currentUser.id, { profile: updated.profile });
        set({ currentUser: updated });
      },
    }),
    {
      name: 'daytrack-auth',
      partialize: (state) => ({
        currentUser: state.currentUser ? {
          ...state.currentUser,
          passwordHash: undefined as unknown as string,
        } : null,
        isAuthenticated: state.isAuthenticated,
        token: state.token,
        refreshToken: state.refreshToken,
        isPaid: state.isPaid,
        paidUntil: state.paidUntil,
      }),
    }
  )
);

// 【token 刷新内存同步】api.ts 的 tryRefreshToken 通过 setStoredAuth 只写 localStorage；
// 若不同步内存态，persist 中间件在任意 set 时（如 checkPaymentStatus/updateProfile）会用
// 内存中的旧 token 覆盖 localStorage 中已刷新的新 token，导致下次刷新使用已被后端
// 轮换吊销的旧 refreshToken 而被静默登出。此处监听事件将最新认证态同步回内存，
// 同时保证刷新失败（localStorage 被清空）时 isAuthenticated 同步为 false，避免"假登录"。
if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_STORAGE_CHANGED_EVENT, () => {
    const { token, refreshToken, isAuthenticated } = getStoredAuth();
    const s = useAuthStore.getState();
    if (s.token !== token || s.refreshToken !== refreshToken || s.isAuthenticated !== isAuthenticated) {
      useAuthStore.setState({ token, refreshToken, isAuthenticated });
    }
  });
}
