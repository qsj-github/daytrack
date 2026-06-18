import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RelatedKnowledgePanel } from '../RelatedKnowledgePanel';

describe('RelatedKnowledgePanel', () => {
  const mockKnowledge = [
    { id: '1', text: '知识点1', source: 'knowledge' as const, subject: '数据结构', score: 0.9 },
    { id: '2', text: '知识点2', source: 'textbook' as const, chapter: '1.1', score: 0.8 },
    { id: '3', text: '知识点3', source: 'knowledge' as const, score: 0.7 },
    { id: '4', text: '知识点4', source: 'knowledge' as const, score: 0.6 },
  ];

  it('renders knowledge list', () => {
    render(<RelatedKnowledgePanel knowledge={mockKnowledge} />);
    expect(screen.getByText('相关知识点')).toBeInTheDocument();
    expect(screen.getByText('知识点1')).toBeInTheDocument();
  });

  it('shows loading state', () => {
    render(<RelatedKnowledgePanel knowledge={[]} loading={true} />);
    expect(screen.getByText('正在检索相关知识点...')).toBeInTheDocument();
  });

  it('returns null when empty', () => {
    const { container } = render(<RelatedKnowledgePanel knowledge={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('handles expand/collapse', () => {
    render(<RelatedKnowledgePanel knowledge={mockKnowledge} />);
    expect(screen.getByText('展开更多 (4)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('展开更多 (4)'));
    expect(screen.getByText('收起')).toBeInTheDocument();
  });

  it('handles click events', () => {
    const handleClick = vi.fn();
    render(<RelatedKnowledgePanel knowledge={mockKnowledge} onKnowledgeClick={handleClick} />);
    fireEvent.click(screen.getByText('知识点1'));
    expect(handleClick).toHaveBeenCalledWith('1');
  });
});
