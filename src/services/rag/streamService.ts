// SSE 流式读取服务，调用后端 /api/rag/* 端点
// 后端编排模式下，前端不再直接调用 AI 提供商，而是通过后端统一处理 RAG 检索与生成

// 生产环境强制 HTTPS，避免 token 在 SSE 流中明文传输
function getStreamApiBase(): string {
  const url = import.meta.env.VITE_API_URL;
  if (!url) {
    if (import.meta.env.PROD) {
      throw new Error('[DayTrack] VITE_API_URL 未配置，生产环境必须设置此变量');
    }
    return 'http://localhost:3001';
  }
  if (import.meta.env.PROD && !url.startsWith('https://')) {
    throw new Error(`[DayTrack] 生产环境 VITE_API_URL 必须使用 HTTPS，当前: ${url}`);
  }
  return url;
}

const API_BASE = getStreamApiBase();

/** 从 localStorage 获取 JWT token */
function getToken(): string | null {
  try {
    const stored = localStorage.getItem('daytrack-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      const token = parsed.state?.token || null;
      return token;
    }
  } catch {
    // 忽略 token 读取异常
  }
  return null;
}

/** 确保用户已登录（有 JWT token），否则抛出清晰错误 */
function requireToken(): string {
  const token = getToken();
  if (!token) {
    throw new Error('请先登录后使用 AI 功能（本地登录不支持 AI 功能，请使用在线登录）');
  }
  return token;
}

/** 额度超限错误 — 携带后端返回的真实用量信息 */
export class QuotaError extends Error {
  used: number;
  limit: number;
  resetAt: string;
  upgradeHint: string | null;

  constructor(
    message: string,
    info: { used: number; limit: number; reset_at: string; upgrade_hint?: string | null },
  ) {
    super(message);
    this.name = 'QuotaError';
    this.used = info.used;
    this.limit = info.limit;
    this.resetAt = info.reset_at;
    this.upgradeHint = info.upgrade_hint ?? null;
  }

  /** 生成用户友好的提示文案 */
  toUserMessage(): string {
    let msg = `今日 AI 额度已用完（已用 ${this.used}/${this.limit} 次）。`;
    if (this.upgradeHint) {
      msg += `\n${this.upgradeHint}`;
    } else {
      msg += '\n明日 0:00 重置，请稍后再试。';
    }
    return msg;
  }
}

// RAG 来源信息
export interface RAGSource {
  text: string;
  score: number;
  collection: string;
  metadata: Record<string, unknown>;
}

// 流式回调
export interface StreamCallbacks {
  onToken: (token: string) => void;
  onDone: (sources: RAGSource[]) => void;
  onError: (error: Error) => void;
}

// 对话消息
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// 题目对象（用于 explain）
export interface ExplainQuestion {
  text: string;
  options?: string[];
  answer?: string;
  explanation?: string;
  // 新增字段（用于 RAG 增强解析与错因诊断）
  questionId?: string;
  userAnswer?: string;
  subject?: string;
  chapter?: string;
}

/** 解析 429 响应并返回带额度信息的 QuotaError */
async function handle429(response: Response): Promise<QuotaError> {
  try {
    const data = await response.json();
    const errorMsg = typeof data.error === 'string' ? data.error : '额度已用尽';
    const detail = data.detail;
    if (detail && typeof detail === 'object' && 'used' in detail && 'limit' in detail) {
      return new QuotaError(errorMsg, {
        used: detail.used,
        limit: detail.limit,
        reset_at: detail.reset_at || '',
        upgrade_hint: detail.upgrade_hint,
      });
    }
    return new QuotaError(errorMsg, { used: 0, limit: 0, reset_at: '' });
  } catch {
    return new QuotaError('额度已用尽', { used: 0, limit: 0, reset_at: '' });
  }
}

/** 解析 SSE 流并触发回调 */
async function parseSSEStream(
  body: ReadableStream<Uint8Array>,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'token') {
              callbacks.onToken(data.content);
            } else if (data.type === 'done') {
              callbacks.onDone(data.sources || []);
            } else if (data.type === 'error') {
              callbacks.onError(new Error(data.message));
            }
          } catch {
            // 忽略无法解析的 SSE 行
          }
        }
      }
    }
  } catch (err) {
    // 用户主动 abort 不算错误，静默忽略
    if (signal?.aborted) return;
    callbacks.onError(err instanceof Error ? err : new Error(String(err)));
  }
}

// 流式知识问答 — 调用 POST /api/rag/chat
export async function streamChat(
  query: string,
  subject: string | undefined,
  history: ChatMessage[],
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const token = requireToken();
    const response = await fetch(`${API_BASE}/api/rag/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, subject, history, stream: true }),
      signal,
    });

    if (response.status === 429) {
      callbacks.onError(await handle429(response));
      return;
    }

    if (!response.ok || !response.body) {
      callbacks.onError(new Error(`请求失败: ${response.status}`));
      return;
    }

    await parseSSEStream(response.body, callbacks, signal);
  } catch (err) {
    // 用户主动 abort 静默忽略
    if (signal?.aborted) return;
    callbacks.onError(err instanceof Error ? err : new Error(String(err)));
  }
}

// 流式题目解析 — 调用 POST /api/rag/explain
export async function streamExplain(
  question: ExplainQuestion,
  subject: string | undefined,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const token = requireToken();
    const response = await fetch(`${API_BASE}/api/rag/explain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        question,
        subject,
        stream: true,
        mode: 'explain',
        user_answer: question.userAnswer,
        chapter: question.chapter,
      }),
      signal,
    });

    if (response.status === 429) {
      callbacks.onError(await handle429(response));
      return;
    }

    if (!response.ok || !response.body) {
      callbacks.onError(new Error(`请求失败: ${response.status}`));
      return;
    }

    await parseSSEStream(response.body, callbacks, signal);
  } catch (err) {
    // 用户主动 abort 静默忽略
    if (signal?.aborted) return;
    callbacks.onError(err instanceof Error ? err : new Error(String(err)));
  }
}

// 非流式知识问答（降级用）
export async function ragChat(
  query: string,
  subject: string | undefined,
  history: ChatMessage[],
): Promise<{ answer: string; sources: RAGSource[] }> {
  const token = requireToken();
  const response = await fetch(`${API_BASE}/api/rag/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, subject, history, stream: false }),
  });

  if (response.status === 429) {
    throw await handle429(response);
  }

  if (!response.ok) {
    throw new Error(`请求失败: ${response.status}`);
  }

  const data = await response.json();
  return {
    answer: data.answer || '',
    sources: data.sources || [],
  };
}

// 非流式题目解析（降级用）
export async function ragExplain(
  question: ExplainQuestion,
  subject: string | undefined,
): Promise<{ answer: string; sources: RAGSource[] }> {
  const token = requireToken();
  const response = await fetch(`${API_BASE}/api/rag/explain`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ question, subject, stream: false }),
  });

  if (response.status === 429) {
    throw await handle429(response);
  }

  if (!response.ok) {
    throw new Error(`请求失败: ${response.status}`);
  }

  const data = await response.json();
  return {
    answer: data.answer || '',
    sources: data.sources || [],
  };
}

// AI 出题 — 调用 POST /api/rag/questions
export async function ragGenerateQuestions(
  topic: string,
  subject: string | undefined,
  count: number,
): Promise<
  Array<{
    text: string;
    options: string[];
    answer: string;
    explanation: string;
    source?: RAGSource;
  }>
> {
  const token = requireToken();
  const response = await fetch(`${API_BASE}/api/rag/questions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ topic, subject, count, stream: false }),
  });

  if (response.status === 429) {
    throw await handle429(response);
  }

  if (!response.ok) {
    throw new Error(`请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.questions || [];
}

// Promise 封装的流式解析：内部调用 streamExplain，收集 token 拼接
export async function ragExplainStream(question: ExplainQuestion, signal?: AbortSignal): Promise<{
  explanation: string;
  sources: RAGSource[];
}> {
  return new Promise((resolve, reject) => {
    let explanation = '';
    let sources: RAGSource[] = [];
    let settled = false;

    // abort 时静默结束：已收集内容则返回，否则 reject AbortError
    signal?.addEventListener('abort', () => {
      if (!settled) {
        settled = true;
        if (explanation) {
          resolve({ explanation, sources });
        } else {
          reject(new DOMException('Aborted', 'AbortError'));
        }
      }
    });

    streamExplain(question, question.subject, {
      onToken: (token) => { explanation += token; },
      onDone: (s) => {
        sources = s;
        if (!settled) {
          settled = true;
          resolve({ explanation, sources });
        }
      },
      onError: (err) => {
        if (!settled) {
          settled = true;
          // 已收到部分内容时，仍然返回（避免内容丢失）
          if (explanation) {
            resolve({ explanation, sources });
          } else {
            reject(err);
          }
        }
      },
    }, signal);
  });
}

// 非流式错因诊断：返回结构化 JSON
export async function ragExplainDiagnose(question: ExplainQuestion): Promise<{
  category: string;
  knowledge_point: string;
  reason: string;
  confidence: number;
  suggestion: string;
}> {
  const token = requireToken();
  const response = await fetch(`${API_BASE}/api/rag/explain`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      question,
      subject: question.subject,
      mode: 'diagnose',
      stream: false,
      user_answer: question.userAnswer,
      chapter: question.chapter,
    }),
  });

  if (response.status === 429) {
    throw await handle429(response);
  }

  if (!response.ok) {
    throw new Error(`请求失败: ${response.status}`);
  }

  return await response.json();
}
