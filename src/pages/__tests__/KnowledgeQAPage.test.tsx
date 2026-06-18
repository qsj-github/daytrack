import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KnowledgeQAPage } from '../KnowledgeQAPage';

vi.mock('@/store/useSettingsStore', () => ({
  useSettingsStore: () => ({
    aiApiKey: 'test',
    aiProvider: 'claude',
    aiModel: 'test',
    aiCustomBaseUrl: '',
  }),
}));

describe('KnowledgeQAPage', () => {
  it('renders page title', () => {
    render(<KnowledgeQAPage />);
    expect(screen.getByText('知识问答')).toBeInTheDocument();
  });

  it('renders subject filter buttons', () => {
    render(<KnowledgeQAPage />);
    expect(screen.getByText('全部科目')).toBeInTheDocument();
    expect(screen.getByText(/数据结构/)).toBeInTheDocument();
  });

  it('renders hot questions', () => {
    render(<KnowledgeQAPage />);
    expect(screen.getByText('热门问题')).toBeInTheDocument();
    expect(screen.getByText('什么是二叉树的遍历？')).toBeInTheDocument();
  });

  it('renders input field', () => {
    render(<KnowledgeQAPage />);
    expect(screen.getByPlaceholderText(/输入你的问题/)).toBeInTheDocument();
  });
});
