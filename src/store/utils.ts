import { useAuthStore } from './useAuthStore';

/** 获取当前用户 ID，未登录时返回 'main' */
export function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}
