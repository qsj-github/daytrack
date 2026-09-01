/**
 * 前端错误上报（全局采集 → POST /api/errors）
 *
 * 采集来源：
 * - window 'error' 事件（资源加载失败 + 未捕获 JS 异常）
 * - 'unhandledrejection'（未捕获的 Promise 拒绝）
 * - App.tsx ErrorBoundary componentDidCatch（渲染错误，额外携带 componentStack）
 *
 * 防风暴（客户端侧，服务端另有 IP 限流兜底）：
 * - 会话内按 kind+message 去重（同错误只报一次）
 * - 每分钟 ≤5 条、每会话 ≤20 条
 * - 自身发送失败静默吞掉，绝不循环上报（fetch reject 走 catch 不再触发全局 handler）
 */

import { API_BASE } from './authStorage';

type ErrorKind = 'window-error' | 'unhandledrejection' | 'errorboundary';

export interface ReportPayload {
  kind: ErrorKind;
  message: string;
  stack?: string;
  page_url?: string;
  user_agent?: string;
  app_version?: string;
}

const SESSION_LIMIT = 20;
const MINUTE_LIMIT = 5;
const MINUTE_MS = 60_000;

let installed = false;
let sessionCount = 0;
const sentKeys = new Set<string>();
const minuteTimestamps: number[] = [];

/** 测试专用：重置全部节流/去重状态 */
export function _resetForTest(): void {
  sessionCount = 0;
  sentKeys.clear();
  minuteTimestamps.length = 0;
}

function withinBudget(now = Date.now()): boolean {
  if (sessionCount >= SESSION_LIMIT) return false;
  // 滑动窗口：清掉 60s 前的时间戳
  while (minuteTimestamps.length > 0) {
    const oldest = minuteTimestamps[0];
    if (oldest === undefined || now - oldest <= MINUTE_MS) break;
    minuteTimestamps.shift();
  }
  return minuteTimestamps.length < MINUTE_LIMIT;
}

function buildPayload(kind: ErrorKind, message: string, stack?: string): ReportPayload {
  return {
    kind,
    message: message.slice(0, 500), // 服务端 String(500) 上限
    stack: stack?.slice(0, 4000),   // 服务端 Text 4000 上限
    page_url: window.location.href.slice(0, 500),
    user_agent: navigator.userAgent.slice(0, 300),
    app_version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown',
  };
}

function send(payload: ReportPayload): void {
  // 防循环：捕获 handler 执行中的异常（fetch 失败本身不 throw 同步错误）
  try {
    void fetch(`${API_BASE}/api/errors`, {
      method: 'POST',
      credentials: 'include', // 登录用户可归因（服务端 get_optional_user）
      keepalive: true,        // 页面卸载时不丢
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => undefined); // 静默吞：绝不上报上报失败
  } catch {
    /* 同步异常（如构造 body 失败）同样静默 */
  }
}

/** 内部入口（导出仅供 ErrorBoundary 复用），做去重与节流后发送 */
export function reportError(kind: ErrorKind, message: string, stack?: string): void {
  if (!message) return;
  const key = `${kind}:${message}`;
  if (sentKeys.has(key)) return;
  if (!withinBudget()) return;

  sentKeys.add(key);
  minuteTimestamps.push(Date.now());
  sessionCount += 1;
  send(buildPayload(kind, message, stack));
}

function handleWindowError(event: ErrorEvent | Event): void {
  // ErrorEvent 携带 message/stack；资源加载失败（Event target 为 Element）降级为描述
  const err = event instanceof ErrorEvent ? event : null;
  const target = (event as { target?: Element | null }).target;
  if (!err && target && (target as HTMLElement).tagName) {
    const el = target as HTMLElement;
    reportError(
      'window-error',
      `ResourceError: <${el.tagName.toLowerCase()}> ${el.getAttribute('src') ?? el.getAttribute('href') ?? ''}`.trim(),
    );
    return;
  }
  reportError('window-error', err?.message ?? 'Unknown window error', err?.error?.stack ?? err?.filename);
}

function handleUnhandledRejection(event: PromiseRejectionEvent): void {
  const reason = event.reason;
  const message =
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unknown promise rejection';
  const stack = reason instanceof Error ? reason.stack : undefined;
  reportError('unhandledrejection', message, stack);
}

/** main.tsx render 前安装全局监听（幂等） */
export function installErrorReporter(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);
}
