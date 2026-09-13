import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useSearchParams } from 'react-router-dom';
import type { PracticeQuestion } from '@/types';
import { resolveKnowledgePointLabel, AITutorDrawer, type TutorContext } from '../AITutorDrawer';
import { mapWithRAG } from '@/services/ragKnowledgeMapper';
import { streamExplain, streamChat } from '@/services/rag/streamService';

vi.mock('@/services/ragKnowledgeMapper', () => ({
  mapWithRAG: vi.fn(),
}));

vi.mock('@/services/rag/streamService', () => ({
  streamExplain: vi.fn(),
  ragExplain: vi.fn(),
  streamChat: vi.fn(),
  ragChat: vi.fn(),
  QuotaError: class QuotaError extends Error {},
}));

describe('resolveKnowledgePointLabel', () => {
  it('知识图谱节点 id 解析为 label', () => {
    // co-1 是计算机组成原理根节点
    expect(resolveKnowledgePointLabel('co-1')).toBe('计算机组成原理');
    expect(resolveKnowledgePointLabel('co-1')).not.toBe('co-1');
  });

  it('未知 nodeId 降级返回原 id', () => {
    expect(resolveKnowledgePointLabel('ds-1.1-concept')).toBe('ds-1.1-concept');
  });
});

describe('AITutorDrawer 考点定位', () => {
  const baseQuestion: PracticeQuestion = {
    id: 'q1',
    type: 'choice',
    question: '某题',
    options: ['A. 选项1', 'B. 选项2', 'C. 选项3', 'D. 选项4'],
    answer: 'A',
    source: 'textbook',
    subject: 'wangdao-organization',
    difficulty: 'medium',
  };

  const context: TutorContext = { type: 'question', question: baseQuestion };

  function KnowledgeStub() {
    const [params] = useSearchParams();
    return <div>focus={params.get('focus')}</div>;
  }

  function renderDrawer() {
    return render(
      <MemoryRouter initialEntries={['/practice']}>
        <Routes>
          <Route
            path="/practice"
            element={
              <AITutorDrawer context={context} isOpen onClose={vi.fn()} onToggle={vi.fn()} />
            }
          />
          <Route path="/knowledge" element={<KnowledgeStub />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  beforeEach(() => {
    vi.mocked(streamExplain).mockImplementation((_q, _s, cb) => {
      cb.onDone([]);
      return Promise.resolve();
    });
    vi.mocked(mapWithRAG).mockResolvedValue({
      questionId: 'q1',
      knowledgePoints: [{ nodeId: 'co-1', confidence: 0.9, source: 'rag' }],
    });
  });

  it('发送后渲染考点 chips，点击跳转知识图谱页并携带 focus', async () => {
    renderDrawer();

    fireEvent.click(screen.getByText('这道题的考点是什么'));

    const chip = await screen.findByText('考点 · 计算机组成原理');
    expect(chip).toBeInTheDocument();

    fireEvent.click(chip);

    await waitFor(() => {
      expect(screen.getByText('focus=co-1')).toBeInTheDocument();
    });
  });
});

describe('AITutorDrawer chapter 型问答', () => {
  const chapterContext: TutorContext = {
    type: 'chapter',
    subject: 'wangdao-structures',
    nodeId: 'ds-1.1-concept',
  };

  it('chapter 型发送后调用 streamChat，并传递 query 与 subject', async () => {
    vi.mocked(streamChat).mockImplementation(async (_query, _subject, _history, cb) => {
      cb.onDone([]);
    });

    render(
      <MemoryRouter>
        <AITutorDrawer
          context={chapterContext}
          isOpen
          onClose={vi.fn()}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText('输入你的问题...'), {
      target: { value: '什么是栈？' },
    });
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(streamChat).toHaveBeenCalledTimes(1);
    });

    const call = vi.mocked(streamChat).mock.calls[0];
    expect(call).toBeTruthy();
    expect(call![0]).toBe('什么是栈？');
    expect(call![1]).toBe('wangdao-structures');
  });
});

describe('AITutorDrawer inline 形态', () => {
  const inlineContext: TutorContext = {
    type: 'chapter',
    subject: 'wangdao-structures',
    nodeId: 'ds-1.1-concept',
  };

  it('inline 展开时渲染侧栏头部与收起按钮', () => {
    render(
      <MemoryRouter>
        <AITutorDrawer
          context={inlineContext}
          isOpen
          onClose={vi.fn()}
          onToggle={vi.fn()}
          variant="inline"
          collapsed={false}
          onToggleCollapse={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('本节问答')).toBeInTheDocument();
    expect(screen.getByLabelText('收起 AI 问答')).toBeInTheDocument();
  });

  it('inline 折叠时渲染竖条展开按钮', () => {
    const onToggleCollapse = vi.fn();
    render(
      <MemoryRouter>
        <AITutorDrawer
          context={inlineContext}
          isOpen
          onClose={vi.fn()}
          onToggle={vi.fn()}
          variant="inline"
          collapsed
          onToggleCollapse={onToggleCollapse}
        />
      </MemoryRouter>,
    );
    const btn = screen.getByLabelText('展开 AI 问答');
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });
});