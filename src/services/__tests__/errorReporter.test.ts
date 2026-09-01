/**
 * errorReporter 行为级测试
 *
 * 覆盖: 同 (kind,message) 去重 / 每分钟 ≤5 / 每会话 ≤20 /
 * payload 含 __APP_VERSION__ / fetch 失败静默不循环 / window error 事件采集
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockFetch } = vi.hoisted(() => ({ mockFetch: vi.fn() }));

vi.stubGlobal('fetch', mockFetch);
// 模拟 vite define 注入的构建期版本常量
vi.stubGlobal('__APP_VERSION__', '0.1.0-test');

import { installErrorReporter, reportError, _resetForTest } from '../errorReporter';

describe('errorReporter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetForTest();
    window.removeEventListener('error', () => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('同 (kind, message) 会话内去重:只发一次', () => {
    mockFetch.mockResolvedValue(new Response('{}'));
    reportError('window-error', 'boom');
    reportError('window-error', 'boom'); // 重复
    reportError('window-error', 'boom'); // 再重复
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('不同 message 或不同 kind 不互相去重', () => {
    mockFetch.mockResolvedValue(new Response('{}'));
    reportError('window-error', 'boom-a');
    reportError('window-error', 'boom-b');
    reportError('unhandledrejection', 'boom-a');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('每分钟 ≤5 条:第 6 条丢弃', () => {
    mockFetch.mockResolvedValue(new Response('{}'));
    for (let i = 0; i < 6; i++) {
      reportError('window-error', `err-${i}`);
    }
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });

  it('滑动窗口推进后恢复配额,但会话总上限 20 仍生效', () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue(new Response('{}'));
    // 4 轮 × 每分钟 5 条 = 20,窗口推进后不违反分钟限
    for (let round = 0; round < 4; round++) {
      vi.setSystemTime(1000 + round * 61_000);
      for (let i = 0; i < 5; i++) {
        reportError('window-error', `err-r${round}-${i}`);
      }
    }
    expect(mockFetch).toHaveBeenCalledTimes(20);

    // 第 21 条:时间已推进(分钟窗口空)但会话上限拦截
    vi.setSystemTime(1000 + 5 * 61_000);
    reportError('window-error', 'err-over-session');
    expect(mockFetch).toHaveBeenCalledTimes(20);
  });

  it('payload 含 __APP_VERSION__/kind/message/page_url/user_agent 且字段截断', () => {
    mockFetch.mockResolvedValue(new Response('{}'));
    reportError('errorboundary', 'x'.repeat(600), 's'.repeat(4500));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockFetch.mock.calls[0]?.[1]?.body as string) as Record<string, unknown>;
    expect(body.kind).toBe('errorboundary');
    expect(body.app_version).toBe('0.1.0-test');
    expect((body.message as string).length).toBe(500); // 服务端 String(500) 上限
    expect((body.stack as string).length).toBe(4000);  // 服务端 Text 4000 上限
    expect(typeof body.page_url).toBe('string');
    expect(typeof body.user_agent).toBe('string');
  });

  it('fetch 失败静默:不抛错、不循环重试', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(() => reportError('window-error', 'boom')).not.toThrow();
    // 触发一次微任务排空,确认 rejection 被 catch 吞掉
    await Promise.resolve();
    expect(() => reportError('window-error', 'boom-2')).not.toThrow();
  });

  it('install 后 window error 事件 → 触发上报', () => {
    mockFetch.mockResolvedValue(new Response('{}'));
    installErrorReporter();
    window.dispatchEvent(new ErrorEvent('error', { message: 'js crash', error: new Error('js crash') }));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockFetch.mock.calls[0]?.[1]?.body as string) as Record<string, unknown>;
    expect(body.kind).toBe('window-error');
    expect(body.message).toBe('js crash');
  });
});
