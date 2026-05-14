const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';

if (import.meta.env.PROD && !import.meta.env.VITE_API_URL) {
  console.error('[DayTrack] VITE_API_URL 未配置！生产环境需要设置此变量指向后端地址');
}

function getToken(): string | null {
  try {
    const stored = localStorage.getItem('daytrack-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.state?.token || null;
    }
  } catch {}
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
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
};

export interface LoginResult {
  token: string;
  user: { id: string; username: string; is_paid: boolean };
}

export interface ProfileResult {
  user: { id: string; username: string; nickname: string; is_paid: boolean; paid_until: string | null };
}

export interface SyncResult {
  synced: number;
}

export interface PaymentResult {
  success: boolean;
  paid_until: string;
}

export interface PracticeRecordDTO {
  id: string;
  questionId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  subject: string;
  chapter?: string;
  source: string;
  sourceLabel?: string;
  answeredAt: number;
  reviewedCount: number;
}
