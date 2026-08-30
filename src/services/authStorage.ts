// 统一的 API base 与认证存储工具
// 抽取自 api.ts / ai.ts / streamService.ts 的重复逻辑，确保 HTTPS / 配置校验只实现一次
// 会话令牌迁入 HttpOnly Cookie 后，localStorage 只保留「是否已登录」的 UI 态，
// 鉴权凭证不再落盘（由浏览器 Cookie 管理，XSS 无法读取）

// 生产环境必须显式配置 VITE_API_URL，缺失时抛错避免静默回退到 localhost
// 生产环境强制 HTTPS，防止密码明文传输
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
  isAuthenticated: boolean;
}

/** 读取 localStorage 中的登录 UI 态，格式异常时返回未登录态 */
export function getStoredAuth(): AuthStorageState {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        isAuthenticated: parsed.state?.isAuthenticated || false,
      };
    }
  } catch {
    /* ignore malformed storage */
  }
  return { isAuthenticated: false };
}

/** 局部更新 localStorage 中的登录 UI 态 */
export function setStoredAuth(updates: Partial<AuthStorageState>): void {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    const parsed = stored ? JSON.parse(stored) : { state: {} };
    parsed.state = { ...parsed.state, ...updates };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(parsed));
    // 通知 auth store 同步内存态：如 401 刷新失败时把 isAuthenticated 置 false，
    // 避免内存态仍显示已登录的"假登录"
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUTH_STORAGE_CHANGED_EVENT, { detail: updates }));
    }
  } catch {
    /* ignore storage errors */
  }
}
