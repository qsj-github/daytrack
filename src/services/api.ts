import type { FeedbackTimeRange, FeedbackListResponse, TextbookByNodeResponse } from '@/types';
import { API_BASE, getStoredAuth, setStoredAuth } from './authStorage';

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const { refreshToken } = getStoredAuth();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        setStoredAuth({ token: null, refreshToken: null, isAuthenticated: false });
        return false;
      }
      const data = await res.json();
      setStoredAuth({
        token: data.token,
        refreshToken: data.refresh_token,
        isAuthenticated: true,
      });
      return true;
    } catch {
      setStoredAuth({ token: null, refreshToken: null, isAuthenticated: false });
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

interface RequestOptions {
  responseType?: 'json' | 'blob';
}

async function request<T>(method: string, path: string, body?: unknown, _retried = false, options: RequestOptions = {}): Promise<T> {
  const { token } = getStoredAuth();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !_retried && path !== '/api/auth/refresh' && path !== '/api/auth/login' && path !== '/api/auth/register') {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return request<T>(method, path, body, true, options);
    }
  }

  if (options.responseType === 'blob') {
    if (!res.ok) throw new Error('请求失败');
    return res.blob() as Promise<T>;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || '请求失败');
  return data as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, false, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, false, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, body, false, options),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('DELETE', path, body, false, options),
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
  // 教材章节内容拉取（不消耗 LLM 配额）
  textbookByNode: (subject: string, nodeId: string, offset: number = 0) =>
    request<TextbookByNodeResponse>('POST', '/api/rag/textbook/by-node', {
      subject,
      node_id: nodeId,
      offset,
      limit: 5,
    }),
  // 登出：吊销 refresh token
  logout: async (refreshToken?: string) => {
    try {
      if (refreshToken) {
        await request('POST', '/api/auth/logout', { refresh_token: refreshToken }, true);
      }
    } catch {
      // 登出失败不影响本地状态清除
    }
  },
};

export interface LoginResult {
  token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string | number; username: string; is_paid: boolean; role?: string };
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

export function updateStoredTokens(token: string, refreshToken: string): void {
  setStoredAuth({ token, refreshToken: refreshToken, isAuthenticated: true });
}

export async function clearStoredAuth(): Promise<void> {
  const { refreshToken } = getStoredAuth();
  setStoredAuth({ token: null, refreshToken: null, isAuthenticated: false });
  // 等待服务器吊销 refresh token，失败不阻塞本地清除
  if (refreshToken) {
    try {
      await api.logout(refreshToken);
    } catch {
      // 服务器吊销失败不影响本地清除
    }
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

