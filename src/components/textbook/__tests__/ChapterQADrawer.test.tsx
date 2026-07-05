import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// 使用 vi.hoisted 确保 mock 函数在 vi.mock 工厂执行前已初始化
// （vi.mock 会被提升到文件顶部，普通 const 会被视为 "used before initialization"）
const { mockStreamChat } = vi.hoisted(() => ({
  mockStreamChat: vi.fn(),
}));

vi.mock('@/services/rag/streamService', () => ({
  streamChat: mockStreamChat,
  QuotaError: class QuotaError extends Error {
    used = 0;
    limit = 0;
    resetAt = '';
    upgradeHint: string | null = null;
    toUserMessage() {
      return '额度已用尽';
    }
  },
}));

vi.mock('@/utils/mathHtml', () => ({
  renderMathHtml: (text: string) => text,
}));

import { ChapterQADrawer } from '../ChapterQADrawer';

describe('ChapterQADrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 模拟流式响应进行中：不立即 resolve，也不调用任何回调
    // 直到 signal.abort() 触发 fetch 抛 AbortError，进入 catch 静默返回
    mockStreamChat.mockImplementation(
      () => new Promise<void>(() => { /* 永不 resolve */ }),
    );
  });

  it('切换章节时重置 streaming 状态（防抽屉永久锁死）', async () => {
    const { rerender } = render(
      <ChapterQADrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );

    // 输入并发送，触发 streaming=true
    const input = screen.getByPlaceholderText('问与本节相关的问题...');
    fireEvent.change(input, { target: { value: '什么是数据结构？' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    // 确认 streamChat 被调用，streaming 为 true（输入框被禁用）
    await waitFor(() => {
      expect(mockStreamChat).toHaveBeenCalledTimes(1);
    });
    expect(input).toBeDisabled();

    // 切换章节 — [nodeId] effect 应重置 streaming=false
    rerender(
      <ChapterQADrawer subject="wangdao-structures" nodeId="ds-1.2-types" onClose={vi.fn()} />,
    );

    // streaming 已重置，新输入框可用
    const newInput = screen.getByPlaceholderText('问与本节相关的问题...');
    expect(newInput).not.toBeDisabled();
  });
});
