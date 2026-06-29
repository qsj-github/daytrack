import type { FeedbackTimeRange, FeedbackListResponse, TextbookByNodeResponse } from '@/types';

// 生产环境必须显式配置 VITE_API_URL，缺失时抛错避免静默回退到 localhost
// 生产环境强制 HTTPS，防止 token/密码明文传输
function getApiBase(): string {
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

const API_BASE = getApiBase();

function getToken(): string | null {
  try {
    const stored = localStorage.getItem('daytrack-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.state?.token || null;
    }
  } catch {
    /* ignore malformed storage */
  }
  return null;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || '请求失败');
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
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
};

export interface LoginResult {
  token: string;
  user: { id: string; username: string; is_paid: boolean; role?: string };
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

