import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// 使用 vi.hoisted 确保 mock 函数在 vi.mock 工厂执行前已初始化
// （vi.mock 会被提升到文件顶部，普通 const 会被视为 "used before initialization"）
const { mockStreamChat, mockRagChat, MockQuotaError } = vi.hoisted(() => ({
  mockStreamChat: vi.fn(),
  mockRagChat: vi.fn(),
  MockQuotaError: class MockQuotaError extends Error {
    used = 0;
    limit = 0;
    resetAt = '';
    upgradeHint: string | null = null;
    toUserMessage() {
      return '额度已用尽';
    }
  },
}));

vi.mock('@/services/rag/streamService', () => ({
  streamChat: mockStreamChat,
  ragChat: mockRagChat,
  QuotaError: MockQuotaError,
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

  it('折叠态渲染为窄边栏，点击后触发 onToggleCollapse', () => {
    const toggle = vi.fn();
    render(
      <ChapterQADrawer
        subject="wangdao-structures"
        nodeId="ds-1.1-concept"
        collapsed={true}
        onToggleCollapse={toggle}
      />,
    );

    const collapsedBtn = screen.getByRole('button', { name: '展开 AI 问答' });
    expect(collapsedBtn).toBeInTheDocument();
    fireEvent.click(collapsedBtn);
    expect(toggle).toHaveBeenCalled();
  });

  it('展开态渲染输入框，点击收起按钮触发 onToggleCollapse', () => {
    const toggle = vi.fn();
    render(
      <ChapterQADrawer
        subject="wangdao-structures"
        nodeId="ds-1.1-concept"
        collapsed={false}
        onToggleCollapse={toggle}
      />,
    );

    expect(screen.getByPlaceholderText('问与本节相关的问题...')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '收起 AI 问答' }));
    expect(toggle).toHaveBeenCalled();
  });
});

describe('ChapterQADrawer 流式失败降级', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function sendQuery(): Promise<void> {
    const input = screen.getByPlaceholderText('问与本节相关的问题...');
    fireEvent.change(input, { target: { value: '什么是二叉树？' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    await waitFor(() => {
      expect(mockStreamChat).toHaveBeenCalledTimes(1);
    });
  }

  it('onError(普通错误) → 降级非流式 ragChat 并渲染兜底内容', async () => {
    mockStreamChat.mockImplementation(
      (_q, _s, _h, callbacks: { onToken: (t: string) => void; onError: (e: Error) => void }) => {
        callbacks.onToken('流式部分内容');
        callbacks.onError(new Error('network down'));
      },
    );
    mockRagChat.mockResolvedValue({ answer: '非流式兜底回答', sources: [] });

    render(
      <ChapterQADrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );
    await sendQuery();

    await waitFor(() => {
      expect(screen.getByText('非流式兜底回答')).toBeInTheDocument();
    });
    expect(mockRagChat).toHaveBeenCalledTimes(1);
    // ragChat 参数:query + subject + 最近 3 轮 history
    expect(mockRagChat).toHaveBeenCalledWith('什么是二叉树？', 'wangdao-structures', []);
  });

  it('onError(QuotaError) → 不降级,渲染额度提示', async () => {
    mockStreamChat.mockImplementation(
      (_q, _s, _h, callbacks: { onToken: (t: string) => void; onError: (e: Error) => void }) => {
        const err = new MockQuotaError('quota exceeded');
        err.used = 30;
        err.limit = 30;
        callbacks.onError(err);
      },
    );

    render(
      <ChapterQADrawer subject="wangdao-structures" nodeId="ds-1.1-concept" onClose={vi.fn()} />,
    );
    await sendQuery();

    await waitFor(() => {
      expect(screen.getByText('今日 AI 问答次数已用尽（30/30），明日重置')).toBeInTheDocument();
    });
    expect(mockRagChat).not.toHaveBeenCalled();
  });
});
