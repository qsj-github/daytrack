import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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

describe('KnowledgeQAPage', () => {
  it('renders page title', () => {
    renderWithRouter(<KnowledgeQAPage />);
    expect(screen.getByText('知识问答')).toBeInTheDocument();
  });

  it('renders subject filter buttons', () => {
    renderWithRouter(<KnowledgeQAPage />);
    expect(screen.getByText('全部科目')).toBeInTheDocument();
    expect(screen.getByText(/数据结构/)).toBeInTheDocument();
  });

  it('renders hot questions', () => {
    renderWithRouter(<KnowledgeQAPage />);
    expect(screen.getByText('热门问题')).toBeInTheDocument();
    expect(screen.getByText('什么是二叉树的遍历？')).toBeInTheDocument();
  });

  it('renders input field', () => {
    renderWithRouter(<KnowledgeQAPage />);
    expect(screen.getByPlaceholderText(/输入你的问题/)).toBeInTheDocument();
  });
});
