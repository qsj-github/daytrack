import type { FeedbackTimeRange, FeedbackListResponse, ErrorReportListResponse, AdminUserListResponse, AdminAuditLogListResponse, AdminKnowledgeNodeRow } from '@/types';
import { API_BASE, setStoredAuth } from './authStorage';

let refreshPromise: Promise<boolean> | null = null;

export async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      // refresh token 在 HttpOnly Cookie 中，body 无需携带；
      // 成功时后端已轮换 refresh token 并重写会话 Cookie
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        setStoredAuth({ isAuthenticated: false });
        return false;
      }
      setStoredAuth({ isAuthenticated: true });
      return true;
    } catch {
      setStoredAuth({ isAuthenticated: false });
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function isAuthEndpoint(url: string): boolean {
  return (
    url.includes('/api/auth/refresh') ||
    url.includes('/api/auth/login') ||
    url.includes('/api/auth/register')
  );
}

/**
 * 带 401→refresh→重试一次的 fetch 封装，供 RAG/流式等裸 fetch 调用复用。
 * 注意：init.body 必须是可重放的（当前调用点均为 JSON 字符串）。
 */
export async function fetchWithAuthRetry(url: string, init?: RequestInit): Promise<Response> {
  const doFetch = () => fetch(url, { credentials: 'include', ...init });
  const res = await doFetch();
  if (res.status !== 401 || isAuthEndpoint(url)) {
    return res;
  }
  const refreshed = await tryRefreshSession();
  if (!refreshed) {
    return res;
  }
  return doFetch();
}

interface RequestOptions {
  responseType?: 'json' | 'blob';
}

async function request<T>(method: string, path: string, body?: unknown, _retried = false, options: RequestOptions = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    // 会话凭证在 HttpOnly Cookie 中；生产前端与 API 跨站部署，需显式携带凭证
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !_retried && path !== '/api/auth/refresh' && path !== '/api/auth/login' && path !== '/api/auth/register') {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return request<T>(method, path, body, true, options);
    }
  }

  if (options.responseType === 'blob') {
    if (!res.ok) {
      const err = new Error('请求失败') as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return res.blob() as Promise<T>;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 携带状态码:调用方(如 practiceSync)需要区分 401 会话失效与不可重试的 4xx
    const err = new Error(data.detail || data.error || '请求失败') as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, false, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, false, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, body, false, options),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('DELETE', path, body, false, options),
  // 启动时校验 Cookie 会话是否仍有效（persist 的 isAuthenticated 只是 UI 态）
  me: () =>
    request<{ id: string; username: string; nickname?: string; is_paid: boolean; is_admin: boolean; role?: string }>(
      'GET',
      '/api/auth/me',
    ),
  scoreEssay: (req: ScoringRequest) => request<ScoringResponse>('POST', '/api/score/essay', req),
  submitFeedback: (content: string) =>
    request<{ id: number; created_at: string }>('POST', '/api/feedback', { content }),
  getFeedbacks: (params: { range: FeedbackTimeRange; page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams({
      range: params.range,
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 20),
    });
    return request<FeedbackListResponse>('GET', `/api/admin/feedback?${qs.toString()}`);
  },
  getErrorReports: (params: { range: FeedbackTimeRange; page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams({
      range: params.range,
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 20),
    });
    return request<ErrorReportListResponse>('GET', `/api/admin/errors?${qs.toString()}`);
  },
  getAdminUsers: (params: { skip?: number; limit?: number; search?: string } = {}) => {
    const qs = new URLSearchParams({
      skip: String(params.skip ?? 0),
      limit: String(params.limit ?? 20),
      ...(params.search ? { search: params.search } : {}),
    });
    return request<AdminUserListResponse>('GET', `/api/admin/users?${qs.toString()}`);
  },
  updateUserStatus: (userId: number, isActive: boolean) =>
    request<{ status: string }>('PUT', `/api/admin/users/${userId}/status`, { is_active: isActive }),
  getAuditLogs: (params: { skip?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams({
      skip: String(params.skip ?? 0),
      limit: String(params.limit ?? 50),
    });
    return request<AdminAuditLogListResponse>('GET', `/api/admin/audit-logs?${qs.toString()}`);
  },
  getKnowledgeTree: (params: { subject?: string } = {}) => {
    const qs = new URLSearchParams(params.subject ? { subject: params.subject } : {});
    const suffix = qs.toString();
    return request<AdminKnowledgeNodeRow[]>('GET', `/api/admin/knowledge-tree${suffix ? `?${suffix}` : ''}`);
  },
  createKnowledgeNode: (payload: {
    subject: string;
    node_id: string;
    label: string;
    parent_id?: string | null;
    level?: number;
    chapter?: string | null;
  }) => request<{ status: string; node_id: string }>('POST', '/api/admin/knowledge-tree', payload),
  renameKnowledgeNode: (nodeId: string, label: string) =>
    request<{ status: string }>('PUT', `/api/admin/knowledge-tree/${encodeURIComponent(nodeId)}`, { label }),
  deleteKnowledgeNode: (nodeId: string) =>
    request<{ status: string }>('DELETE', `/api/admin/knowledge-tree/${encodeURIComponent(nodeId)}`),
  // 登出：服务端吊销 Cookie 中的 refresh token 并清除会话 Cookie
  logout: async () => {
    try {
      await request('POST', '/api/auth/logout', undefined, true);
    } catch {
      // 登出失败不影响本地状态清除
    }
  },
};

export interface LoginResult {
  // token 改由 HttpOnly Cookie 携带，body 只回业务字段
  user: { id: string | number; username: string; is_paid: boolean; role?: string };
  expires_in: number;
}

export interface PaymentStatus {
  is_paid: boolean;
  paid_until: string | null;
  plan: 'free' | 'pro';
  limits: {
    free: { llm_per_minute: number; llm_per_day: number; scoring_per_minute: number; scoring_per_day: number };
    paid: { llm_per_minute: number; llm_per_day: number; scoring_per_minute: number; scoring_per_day: number };
  };
}

export async function clearStoredAuth(): Promise<void> {
  setStoredAuth({ isAuthenticated: false });
  // 请求服务端吊销会话，失败不阻塞本地清除
  try {
    await api.logout();
  } catch {
    // 服务器吊销失败不影响本地清除
  }
}

// ==================== 简答题评分 ====================

export interface SubScoreDTO {
  subId: string;
  label: string;
  maxScore: number;
  score: number;
}

export interface ScoringResponse {
  score: number;
  maxScore: number;
  subScores: SubScoreDTO[];
}

export interface ScoringRequest {
  questionId: string;
  questionType: 'essay' | 'short-answer' | 'translation' | 'writing';
  questionText: string;
  referenceAnswer: string;
  userAnswer: string;
  maxScore: number;
}

// ==================== 密码校验规则 ====================

export function validatePassword(password: string): string | null {
  if (password.length < 8) return '密码长度至少8位';
  if (password.length > 128) return '密码长度不能超过128位';
  if (!/[A-Za-z]/.test(password)) return '密码必须包含至少一个字母';
  if (!/\d/.test(password)) return '密码必须包含至少一个数字';
  return null;
}

