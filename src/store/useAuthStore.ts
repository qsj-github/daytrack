import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { db, setActiveDbUser } from '../lib/db';
import { migrateLegacyDbToUser } from '../services/legacyDbMigration';
import { type User, type UserRole, type UserProfile } from '../types';
import { api, type LoginResult, type PaymentStatus } from '../services/api';
import { getStoredAuth, AUTH_STORAGE_CHANGED_EVENT } from '../services/authStorage';
import { useQuestionNoteStore } from './useQuestionNoteStore';
import { usePracticeStore } from './usePracticeStore';
import toast from 'react-hot-toast';

// 本地离线登录（含 IndexedDB 密码哈希校验、seedAdmin）已下线，统一走后端在线鉴权。
// 会话令牌在 HttpOnly Cookie 中（XSS 不可读），本 store 只保存用户信息与登录 UI 态。

interface AuthState {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPaid: boolean;
  paidUntil: string | null;

  seedAdmin: () => Promise<void>;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, nickname?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  /** 启动时校验 Cookie 会话是否仍有效（persist 的 isAuthenticated 只是 UI 态） */
  verifySession: () => Promise<void>;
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
          // 切换到当前用户的独立 IndexedDB 命名空间（D5）；登出不清空，切回游客库。
          setActiveDbUser(String(localUser.id));
          // 老用户一次性迁移：旧单库 DayTrackDB 中属于本账号的数据 → 当前用户命名空间
          try {
            await migrateLegacyDbToUser(String(localUser.id));
          } catch (err) {
            console.warn('[db] 旧版本地数据迁移失败（不阻塞登录）:', err);
          }
          // 本地缓存写入失败不应吞掉已成功的后端认证（否则走 catch 报"登录失败"）
          try {
            await db.users.put(localUser);
          } catch {
            // IndexedDB 不可用/配额满时忽略，登录态以后端返回为准
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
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
          // 切换到当前用户的独立 IndexedDB 命名空间（D5）
          setActiveDbUser(String(localUser.id));
          // 老用户一次性迁移：旧单库 DayTrackDB → 当前用户命名空间（新注册用户通常无旧数据）
          try {
            await migrateLegacyDbToUser(String(localUser.id));
          } catch (err) {
            console.warn('[db] 旧版本地数据迁移失败（不阻塞注册）:', err);
          }
          // 本地缓存写入失败不应吞掉已成功的后端认证（否则走 catch 报"注册失败"）
          try {
            await db.users.put(localUser);
          } catch {
            // IndexedDB 不可用/配额满时忽略，登录态以后端返回为准
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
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
        // 先清除本地状态，确保 UI 立即响应（即使服务器吊销失败也不阻塞登出）
        // D5：登出只切回游客命名空间，不删除/不清空用户库，保留未同步进度。
        setActiveDbUser('main');
        set({
          currentUser: null,
          isAuthenticated: false,
          isPaid: false,
          paidUntil: null,
        });
        usePracticeStore.getState().reset();
        useQuestionNoteStore.getState().clearNotes();
        toast.success('已退出登录');
        // 服务端吊销 Cookie 中的 refresh token 并清除会话 Cookie，失败不阻塞登出
        await api.logout();
      },

      verifySession: async () => {
        if (!get().isAuthenticated) return;
        try {
          await api.me();
          // 已持久化登录态刷新页面时也触发一次旧库迁移（幂等；无旧数据则直接返回）
          const uid = get().currentUser?.id;
          if (uid !== undefined && uid !== null && String(uid) !== '') {
            try {
              await migrateLegacyDbToUser(String(uid));
            } catch (err) {
              console.warn('[db] 旧版本地数据迁移失败（不阻塞会话恢复）:', err);
            }
          }
        } catch {
          // Cookie 会话已失效（过期/服务端无会话）：静默清态，消除"假登录"
          setActiveDbUser('main');
          set({ currentUser: null, isAuthenticated: false, isPaid: false, paidUntil: null });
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
          setActiveDbUser(String(localUser.id));
          try {
            await migrateLegacyDbToUser(String(localUser.id));
          } catch (err) {
            console.warn('[db] 旧版本地数据迁移失败（不阻塞登录）:', err);
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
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
          setActiveDbUser(String(localUser.id));
          try {
            await migrateLegacyDbToUser(String(localUser.id));
          } catch (err) {
            console.warn('[db] 旧版本地数据迁移失败（不阻塞注册）:', err);
          }
          set({
            currentUser: localUser,
            isAuthenticated: true,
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
      version: 1,
      // v0 → v1：token/refreshToken 迁入 HttpOnly Cookie，从 localStorage 清除残留字段
      migrate: (persisted) => {
        const s = (persisted ?? {}) as Partial<AuthState> & Record<string, unknown>;
        return {
          currentUser: (s.currentUser ?? null) as AuthState['currentUser'],
          isAuthenticated: Boolean(s.isAuthenticated),
          isPaid: Boolean(s.isPaid),
          paidUntil: (s.paidUntil as string | null) ?? null,
        };
      },
      partialize: (state) => ({
        currentUser: state.currentUser ? {
          ...state.currentUser,
          passwordHash: undefined as unknown as string,
        } : null,
        isAuthenticated: state.isAuthenticated,
        isPaid: state.isPaid,
        paidUntil: state.paidUntil,
      }),
    }
  )
);

// 【登录 UI 态同步】api.ts 的 tryRefreshSession 通过 setStoredAuth 只写 localStorage；
// 若刷新失败（isAuthenticated=false），此处监听事件把内存态同步为未登录，避免"假登录"。
if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_STORAGE_CHANGED_EVENT, () => {
    const { isAuthenticated } = getStoredAuth();
    const s = useAuthStore.getState();
    if (s.isAuthenticated !== isAuthenticated) {
      if (!isAuthenticated) setActiveDbUser('main');
      useAuthStore.setState({ isAuthenticated });
    }
  });
}
