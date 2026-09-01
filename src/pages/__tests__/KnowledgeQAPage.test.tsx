import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { KnowledgeQAPage } from '../KnowledgeQAPage';

vi.mock('@/store/useSettingsStore', () => ({
  useSettingsStore: () => ({ settings: null, fetchSettings: vi.fn() }),
}));

// 页面内部使用 router 钩子，需要 Router 上下文
function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

/**
 * effect 里的 qaHistoryService.getAll(...) 走 fake-indexeddb(宏任务回调),
 * 同步断言后立刻结束测试会让 promise 在 jsdom teardown 后才 settle,
 * dispatchSetState 引用已销毁的 window 产生 unhandled rejection——
 * 每个用例 render 后冲一次宏任务让 setState 落在 jsdom 存活期内。
 */
async function flushEffects(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

describe('KnowledgeQAPage', () => {
  it('renders page title', async () => {
    renderWithRouter(<KnowledgeQAPage />);
    await flushEffects();
    expect(screen.getByText('知识问答')).toBeInTheDocument();
  });

  it('renders subject filter buttons', async () => {
    renderWithRouter(<KnowledgeQAPage />);
    await flushEffects();
    expect(screen.getByText('全部科目')).toBeInTheDocument();
    expect(screen.getByText(/数据结构/)).toBeInTheDocument();
  });

  it('renders hot questions', async () => {
    renderWithRouter(<KnowledgeQAPage />);
    await flushEffects();
    expect(screen.getByText('热门问题')).toBeInTheDocument();
    expect(screen.getByText('什么是二叉树的遍历？')).toBeInTheDocument();
  });

  it('renders input field', async () => {
    renderWithRouter(<KnowledgeQAPage />);
    await flushEffects();
    expect(screen.getByPlaceholderText(/输入你的问题/)).toBeInTheDocument();
  });
});
