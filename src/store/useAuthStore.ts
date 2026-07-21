import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db } from '../lib/db';
import { type User, type UserRole, type UserProfile } from '../types';
import { api, type LoginResult, type PaymentStatus } from '../services/api';
import { useQuestionNoteStore } from './useQuestionNoteStore';
import toast from 'react-hot-toast';

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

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
  logout: () => void;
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
        if (import.meta.env.PROD) {
          console.warn('[DayTrack] 生产环境已禁用本地 seedAdmin，请使用后端登录');
          return;
        }
        try {
          const existing = await db.users.where('username').equals('admin').first();
          if (!existing) {
            const passwordHash = await hashPassword('admin123');
            await db.users.add({
              id: 'admin',
              username: 'admin',
              passwordHash,
              role: 'admin',
              nickname: '管理员',
              avatar: '👑',
              createdAt: Date.now(),
            });
          }
        } catch (err) {
          console.error('Seed admin failed:', err);
        }
      },

      login: async (username, password) => {
        set({ isLoading: true });
        try {
          try {
            const data = await api.post<LoginResult>('/api/auth/login', { username, password });
            const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
            const localUser: User = {
              id: String(data.user.id),
              username: data.user.username,
              passwordHash: '',
              role: (data.user.role as UserRole) || 'user',
              nickname: data.user.username,
              avatar: avatars[Math.floor(Math.random() * avatars.length)],
              createdAt: Date.now(),
            };
            await db.users.put(localUser);
            set({
              currentUser: localUser,
              isAuthenticated: true,
              token: data.token,
              refreshToken: data.refresh_token,
              isPaid: data.user.is_paid,
            });
            toast.success(`欢迎回来，${localUser.nickname}！`);
            return true;
          } catch (onlineErr) {
            const errorMsg = onlineErr instanceof Error ? onlineErr.message : String(onlineErr);
            // 生产环境禁止本地离线回退，避免任意设备上通过猜测密码绕过认证
            if (import.meta.env.PROD) {
              toast.error('登录服务暂时不可用，请检查网络后重试');
              console.warn('[login] 生产环境后端登录失败，禁用本地回退:', errorMsg);
              return false;
            }
            console.warn('[login] 开发环境后端登录失败, fallback 到本地:', errorMsg);
          }

          // 以下本地回退逻辑仅在开发环境执行
          const user = await db.users.where('username').equals(username).first();
          if (!user) {
            toast.error('用户不存在');
            return false;
          }

          const hash = await hashPassword(password);
          if (hash !== user.passwordHash) {
            toast.error('密码错误');
            return false;
          }

          set({ currentUser: user, isAuthenticated: true, token: null, refreshToken: null });
          toast.success(`欢迎回来，${user.nickname}！`);
          return true;
        } catch (err) {
          toast.error('登录失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      register: async (username, password, nickname) => {
        set({ isLoading: true });
        try {
          try {
            const data = await api.post<LoginResult>('/api/auth/register', { username, password });
            const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
            const localUser: User = {
              id: String(data.user.id),
              username: data.user.username,
              passwordHash: '',
              role: (data.user.role as UserRole) || 'user',
              nickname: nickname || data.user.username,
              avatar: avatars[Math.floor(Math.random() * avatars.length)],
              createdAt: Date.now(),
            };
            await db.users.put(localUser);
            set({
              currentUser: localUser,
              isAuthenticated: true,
              token: data.token,
              refreshToken: data.refresh_token,
              isPaid: data.user.is_paid,
            });
            toast.success(`注册成功，欢迎你，${localUser.nickname}！`);
            return true;
          } catch (onlineErr) {
            const errorMsg = onlineErr instanceof Error ? onlineErr.message : String(onlineErr);
            if (errorMsg.includes('已存在') || errorMsg.includes('用户名') || errorMsg.includes('密码') || errorMsg.includes('长度') || errorMsg.includes('包含')) {
              toast.error(errorMsg);
              return false;
            }
            if (import.meta.env.PROD) {
              toast.error('注册服务暂时不可用，请稍后重试');
              return false;
            }
            console.warn('[register] 后端注册失败, 开发环境 fallback 到本地:', errorMsg);
          }

          const existing = await db.users.where('username').equals(username).first();
          if (existing) {
            toast.error('用户名已存在');
            return false;
          }

          const passwordHash = await hashPassword(password);
          const id = crypto.randomUUID();
          const avatars = ['🧙', '🧑‍💻', '📚', '🎯', '💡', '🔬', '🚀', '🎨'];
          const user: User = {
            id,
            username,
            passwordHash,
            role: 'user',
            nickname: nickname || username,
            avatar: avatars[Math.floor(Math.random() * avatars.length)],
            createdAt: Date.now(),
          };

          await db.users.add(user);
          set({ currentUser: user, isAuthenticated: true, token: null, refreshToken: null });
          toast.success(`注册成功（离线模式），欢迎你，${user.nickname}！`);
          return true;
        } catch (err) {
          toast.error('注册失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      logout: () => {
        const { refreshToken } = get();
        if (refreshToken) {
          api.logout(refreshToken).catch(() => {});
        }
        set({
          currentUser: null,
          isAuthenticated: false,
          token: null,
          refreshToken: null,
          isPaid: false,
          paidUntil: null,
        });
        useQuestionNoteStore.getState().clearNotes();
        toast.success('已退出登录');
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
            avatar: avatars[Math.floor(Math.random() * avatars.length)],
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
            avatar: avatars[Math.floor(Math.random() * avatars.length)],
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
