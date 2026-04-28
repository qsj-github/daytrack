import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db } from '../lib/db';
import { type User, type UserRole } from '../types';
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

  seedAdmin: () => Promise<void>;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, nickname?: string) => Promise<boolean>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      isAuthenticated: false,
      isLoading: false,

      seedAdmin: async () => {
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

          set({ currentUser: user, isAuthenticated: true });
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
        set({ currentUser: null, isAuthenticated: false });
        toast.success('已退出登录');
      },
    }),
    {
      name: 'daytrack-auth',
      partialize: (state) => ({
        currentUser: state.currentUser,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
