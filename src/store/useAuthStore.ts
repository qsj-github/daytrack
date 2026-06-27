import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db } from '../lib/db';
import { type User, type UserRole, type UserProfile } from '../types';
import { api, type LoginResult } from '../services/api';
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
      isPaid: false,
      paidUntil: null,

      seedAdmin: async () => {
        // 安全：生产环境禁止本地 seedAdmin，避免 admin/admin123 默认凭证被滥用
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
          // 优先尝试后端在线登录 —— 成功则拿到 JWT token，AI 功能（RAG 问答）可用。
          // 失败则 fallback 到本地 IndexedDB 登录，保证离线场景下基础功能可用。
          try {
            const data = await api.post<LoginResult>('/api/auth/login', { username, password });
            // 同步后端用户到本地 IndexedDB（便于离线时仍可读取用户信息）
            const localUser: User = {
              id: String(data.user.id),
              username: data.user.username,
              passwordHash: '',
              role: (data.user.role as UserRole) || 'user',
              nickname: data.user.username,
              avatar: '📚',
              createdAt: Date.now(),
            };
            await db.users.put(localUser);
            set({
              currentUser: localUser,
              isAuthenticated: true,
              token: data.token,
              isPaid: data.user.is_paid,
            });
            toast.success(`欢迎回来，${localUser.nickname}！`);
            return true;
          } catch (onlineErr) {
            console.warn('[login] 后端登录失败, fallback 到本地:', onlineErr instanceof Error ? onlineErr.message : onlineErr);
            // 后端不可用，继续走本地登录 fallback
          }

          // 本地 IndexedDB 登录 fallback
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

          set({ currentUser: user, isAuthenticated: true, token: null });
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
          set({ currentUser: user, isAuthenticated: true });
          toast.success('注册成功！');
          return true;
        } catch (err) {
          toast.error('注册失败');
          return false;
        } finally {
          set({ isLoading: false });
        }
      },

      logout: () => {
        set({ currentUser: null, isAuthenticated: false, token: null, isPaid: false, paidUntil: null });
        useQuestionNoteStore.getState().clearNotes();
        toast.success('已退出登录');
      },

      checkPaymentStatus: async () => {
        try {
          const data = await api.get<{ is_paid: boolean; paid_until: string | null }>('/api/payment/status');
          set({ isPaid: data.is_paid, paidUntil: data.paid_until });
        } catch {
          // 后端不可用时保持离线状态
        }
      },

      syncLogin: async (username, password) => {
        set({ isLoading: true });
        try {
          const data = await api.post<LoginResult>('/api/auth/login', { username, password });
          const localUser: User = {
            id: data.user.id,
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: data.user.username,
            avatar: '📚',
            createdAt: Date.now(),
          };
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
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
          const localUser: User = {
            id: data.user.id,
            username: data.user.username,
            passwordHash: '',
            role: (data.user.role as UserRole) || 'user',
            nickname: data.user.username,
            avatar: '📚',
            createdAt: Date.now(),
          };
          set({
            currentUser: localUser,
            isAuthenticated: true,
            token: data.token,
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
        // 更新 IndexedDB
        await db.users.update(currentUser.id, { profile: updated.profile });
        // 更新 store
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
        isPaid: state.isPaid,
        paidUntil: state.paidUntil,
      }),
    }
  )
);
