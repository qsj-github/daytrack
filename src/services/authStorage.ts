// 统一的 API base 与认证存储工具
// 抽取自 api.ts / ai.ts / streamService.ts 的重复逻辑，确保 HTTPS / 配置校验只实现一次

// 生产环境必须显式配置 VITE_API_URL，缺失时抛错避免静默回退到 localhost
// 生产环境强制 HTTPS，防止 token/密码明文传输
export function getApiBase(): string {
  const url = import.meta.env.VITE_API_URL;
  if (!url) {
    if (import.meta.env.PROD) {
      throw new Error('[DayTrack] VITE_API_URL 未配置，生产环境必须设置此变量指向后端地址');
    }
    return 'http://localhost:3001';
  }
  if (import.meta.env.PROD && !url.startsWith('https://')) {
    throw new Error(`[DayTrack] 生产环境 VITE_API_URL 必须使用 HTTPS，当前: ${url}`);
  }
  return url;
}

export const API_BASE = getApiBase();

export const AUTH_STORAGE_KEY = 'daytrack-auth';

/** setStoredAuth 写入成功后派发的事件名，供 useAuthStore 同步内存态 */
export const AUTH_STORAGE_CHANGED_EVENT = 'daytrack-auth-storage-changed';

export interface AuthStorageState {
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
}

/** 读取 localStorage 中的认证状态，格式异常时返回未登录态 */
export function getStoredAuth(): AuthStorageState {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        token: parsed.state?.token || null,
        refreshToken: parsed.state?.refreshToken || null,
        isAuthenticated: parsed.state?.isAuthenticated || false,
      };
    }
  } catch {
    /* ignore malformed storage */
  }
  return { token: null, refreshToken: null, isAuthenticated: false };
}

/** 局部更新 localStorage 中的认证状态 */
export function setStoredAuth(updates: Partial<AuthStorageState>): void {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    const parsed = stored ? JSON.parse(stored) : { state: {} };
    parsed.state = { ...parsed.state, ...updates };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(parsed));
    // 通知 auth store 同步内存态：token 刷新走本函数只写 localStorage，
    // 若不同步，zustand persist 在下次 set 时会用内存中的旧 token 覆盖此处写入的新 token，
    // 导致下次刷新使用已被后端轮换吊销的旧 refreshToken 而被登出
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUTH_STORAGE_CHANGED_EVENT, { detail: updates }));
    }
  } catch {
    /* ignore storage errors */
  }
}

/** 便捷方法：仅获取 JWT token */
export function getToken(): string | null {
  return getStoredAuth().token;
}
