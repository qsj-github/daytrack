/**
 * AI 离线队列
 * 离线时将 AI 请求存入 IndexedDB，恢复网络后自动批量处理
 */

import { safeId } from '../utils/uuid';

export interface QueuedAiRequest {
  id: string;
  type: 'explanation' | 'analysis' | 'errorGeneDiagnosis';
  payload: Record<string, unknown>;
  /** 入队账号。消费时只处理与当前会话匹配的条目，防止跨账号代跑（回写他人记录错因/污染补弱计划）。修复前入库的无戳条目视为遗留数据照常消费，由 handler 做记录归属兜底。 */
  userId?: string;
  createdAt: number;
  retries: number;
  status: 'pending' | 'processing' | 'done' | 'failed';
  result?: unknown;
  error?: string;
}

const MAX_RETRIES = 3;
const BATCH_SIZE = 5;

/** 并发保护：避免多个 processQueue 同时消费同一队列造成重复 AI 调用 */
let processing = false;

// 模块加载时恢复：上次页面关闭/崩溃遗留的 processing 请求重置为 pending，
// 否则它们既不会被消费，也会让 getQueueStats 永远报告 stale 条目
(function recoverInterruptedRequests(): void {
  try {
    const queue = getQueue();
    if (queue.some(r => r.status === 'processing')) {
      saveQueue(queue.map(r => (r.status === 'processing' ? { ...r, status: 'pending' } : r)));
    }
  } catch { /* 恢复失败不阻塞模块加载 */ }
})();

/**
 * 入队：AI 请求失败/离线时调用。
 * 带 payload.recordId 的类型按 (type, recordId) 去重——同一错题的待重试诊断
 * 只保留一条，避免诊断重试风暴。
 *
 * userId 必填：条目归属账号，消费时按当前会话过滤（多账号共用浏览器场景）。
 */
export async function enqueueAiRequest(
  type: QueuedAiRequest['type'],
  payload: Record<string, unknown>,
  userId: string,
): Promise<string> {
  const queue = getQueue();
  const recordId = typeof payload.recordId === 'string' ? payload.recordId : null;
  if (recordId) {
    const dup = queue.find(
      r =>
        r.type === type &&
        r.status !== 'done' &&
        (r.payload as { recordId?: unknown }).recordId === recordId
    );
    if (dup) return dup.id;
  }

  const id = safeId();
  const request: QueuedAiRequest = {
    id,
    type,
    payload,
    userId,
    createdAt: Date.now(),
    retries: 0,
    status: 'pending',
  };

  // 存入 localStorage（IndexedDB 需要表定义，用 localStorage 简化）
  queue.push(request);
  saveQueue(queue);

  return id;
}

/**
 * 获取队列状态
 */
export function getQueueStats(): { pending: number; processing: number; failed: number } {
  const queue = getQueue();
  return {
    pending: queue.filter(r => r.status === 'pending').length,
    processing: queue.filter(r => r.status === 'processing').length,
    failed: queue.filter(r => r.status === 'failed').length,
  };
}

/**
 * 消费队列：恢复网络后调用
 * 返回已处理的结果
 *
 * 并发保护 + 增量合并写入：处理期间新入队的请求不会被旧快照覆盖；
 * 多次触发（如 online 事件连发）不会重复消费同一批请求。
 *
 * 账号隔离：opts.userId 传当前会话账号（必传，见 useNetworkStatus）；
 * 归属他人的带戳条目延迟保留（不消费、不烧重试，等其账号登回再跑）；
 * 修复前入库的无戳遗留条目照常消费，由 handler 校验记录归属兜底。
 */
export async function processQueue(
  handler: (type: string, payload: Record<string, unknown>) => Promise<unknown>,
  opts?: { userId?: string },
): Promise<QueuedAiRequest[]> {
  if (processing) return [];
  processing = true;
  try {
    const queue = getQueue();
    const pending = queue.filter(
      r =>
        r.status === 'pending' &&
        (r.userId === undefined || r.userId === opts?.userId),
    );

    if (pending.length === 0) return [];

    const processed: QueuedAiRequest[] = [];
    const batch = pending.slice(0, BATCH_SIZE);

    for (const request of batch) {
      request.status = 'processing';
      mergeQueue([request]);

      try {
        const result = await handler(request.type, request.payload);
        request.status = 'done';
        request.result = result;
        processed.push(request);
      } catch (err) {
        request.retries++;
        if (request.retries >= MAX_RETRIES) {
          request.status = 'failed';
          request.error = err instanceof Error ? err.message : 'Unknown error';
        } else {
          request.status = 'pending'; // 重试
        }
      }

      mergeQueue([request]);
    }

    return processed;
  } finally {
    processing = false;
  }
}

/**
 * 清空队列
 */
export function clearQueue(): void {
  localStorage.removeItem('ai-offline-queue');
}

/**
 * 获取失败的请求（用于手动重试）
 */
export function getFailedRequests(): QueuedAiRequest[] {
  return getQueue().filter(r => r.status === 'failed');
}

// ---- 内部工具 ----

function getQueue(): QueuedAiRequest[] {
  try {
    const raw = localStorage.getItem('ai-offline-queue');
    const parsed = raw ? JSON.parse(raw) : [];
    // 存储内容可能被外物损坏（非数组），此时按空队列处理
    return Array.isArray(parsed) ? (parsed as QueuedAiRequest[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueuedAiRequest[]): void {
  try {
    localStorage.setItem('ai-offline-queue', JSON.stringify(queue));
  } catch (err) {
    // 写入失败（如 localStorage 配额耗尽）只记日志，不中断入队/消费流程
    console.error('[aiOfflineQueue] 队列写入失败:', err);
  }
}

/** 按请求 id 将内存更新合并进最新持久化队列，避免覆盖处理期间新入队的请求 */
function mergeQueue(updated: QueuedAiRequest[]): void {
  const byId = new Map(updated.map(r => [r.id, r]));
  const current = getQueue().map(r => byId.get(r.id) ?? r);
  saveQueue(current.filter(r => r.status !== 'done'));
}
