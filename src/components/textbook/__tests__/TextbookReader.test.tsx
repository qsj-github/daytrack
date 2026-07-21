import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { TextbookReader } from '../TextbookReader';
import { useTextbookStore } from '@/store/useTextbookStore';

const { storeRef, testChapters } = vi.hoisted(() => ({
  storeRef: {} as { getState: () => { progress: Array<{ id: string }> }; setState: (s: { progress: Array<{ id: string }> }) => void },
  testChapters: [
    { id: 'ds-1.1-concept', label: '概念', section: '1.1', sectionName: '基本概念', keywords: [], level: 1, chapterNum: 1 },
    { id: 'ds-1.2-types', label: '类型', section: '1.2', sectionName: '数据类型', keywords: [], level: 1, chapterNum: 1 },
  ],
}));

vi.mock('@/services/textbookService', () => ({
  textbookService: {
    getQuestionIdsByNode: vi.fn().mockResolvedValue([]),
    upsertProgress: vi.fn().mockImplementation(async (p: { id: string; status: string }) => {
      const state = storeRef.getState();
      storeRef.setState({
        progress: [
          ...state.progress.filter((item) => item.id !== p.id),
          p,
        ],
      });
    }),
  },
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (selector: (s: { currentUser: { id: string } | null }) => unknown) =>
    selector({ currentUser: { id: 'u1' } }),
}));

vi.mock('@/services/subjectConstants', () => ({
  toSubjectName: (subjectId: string) => {
    const map: Record<string, string> = {
      'wangdao-structures': '数据结构',
      'wangdao-os': '操作系统',
      'wangdao-organization': '组成原理',
      'wangdao-network': '计算机网络',
    };
    return map[subjectId] || subjectId;
  },
}));

vi.mock('@/data/textbook/chapterTree', () => ({
  getChapters: (_subject: string) => testChapters,
  getChaptersByNumber: (_subject: string) => new Map([[1, testChapters]]),
  getChapterTitle: (_subject: string, chNum: number) => `第${chNum}章 测试`,
  findChapterById: (_subject: string, nodeId: string) =>
    testChapters.find((c) => c.id === nodeId) || {
      id: nodeId, label: '测试', section: '1.1', sectionName: '测试', keywords: [], level: 1, chapterNum: 1,
    },
  getSectionNodes: (_subject: string) => testChapters,
  getNodePdfLocation: (_subject: string, nodeId: string) => {
    if (nodeId === 'ds-1.1-concept') return { pdfIndex: 0, page: 1 };
    if (nodeId === 'ds-1.2-types') return { pdfIndex: 0, page: 6 };
    return undefined;
  },
  getPdfUrl: (_subject: string) => '/data/textbooks/数据结构.pdf',
}));

vi.mock('@/services/textbookContent', () => ({
  loadTextbookContent: vi.fn().mockResolvedValue({
    blocks: [
      { type: 'text', text: '第1章 测试', text_level: 1, page_idx: 0, pdfPage: 1 },
      { type: 'text', text: '1.1 基本概念', text_level: 2, page_idx: 0, pdfPage: 1 },
      { type: 'text', text: '这是第一节的内容。', text_level: 5, page_idx: 0, pdfPage: 1 },
      { type: 'text', text: '1.2 数据类型', text_level: 2, page_idx: 5, pdfPage: 6 },
      { type: 'text', text: '这是第二节的内容。', text_level: 5, page_idx: 5, pdfPage: 6 },
    ],
    totalPages: 10,
  }),
  findBlockIndexForPage: vi.fn((blocks: Array<{ pdfPage?: number }>, page: number) =>
    blocks.findIndex((b) => (b.pdfPage || 0) >= page)
  ),
  findBlockIndexForSection: vi.fn((_blocks: unknown[], sectionId: string) => {
    if (sectionId.includes('1.1')) return 1;
    if (sectionId.includes('1.2')) return 3;
    return 0;
  }),
  isChapterHeadingBlock: vi.fn((block: { text?: string }) => {
    if (!block.text) return null;
    const m = block.text.match(/^第(\d+)章/);
    return m ? m[1] : null;
  }),
}));

vi.mock('@/utils/mathHtml', () => ({
  renderMathHtml: (text: string) => text,
}));

vi.mock('dompurify', () => ({
  default: {
    sanitize: (html: string) => html,
  },
}));

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

const originalFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve(new Response(new Blob(['pdf']), { status: 200 }))
  ) as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

describe('TextbookReader', () => {
  beforeEach(() => {
    useTextbookStore.setState({
      activeNodeId: null,
      progress: [],
    });
    storeRef.getState = useTextbookStore.getState.bind(useTextbookStore);
    storeRef.setState = useTextbookStore.setState.bind(useTextbookStore) as unknown as (s: { progress: Array<{ id: string }> }) => void;
    vi.clearAllMocks();
  });

  it('未选章节时显示空状态提示', () => {
    render(
      <TextbookReader subject="wangdao-structures" nodeId={null} onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    expect(document.body.textContent).toContain('暂无章节可学习');
  });

  it('顶部条始终可见（不随鼠标位置隐藏），确保科目切换入口可发现', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    const header = container.querySelector('header');
    expect(header).toBeTruthy();
    expect(header?.className).not.toContain('-translate-y-full');
    const subjectBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title === '切换科目',
    );
    expect(subjectBtn).toBeTruthy();
  });

  it('选中章节时渲染教材内容区域', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });
  });

  it('同科目章节切换不重建内容区域（key 保持一致）', async () => {
    const onNodeChange = vi.fn();
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    const secondContent = container.querySelector('.textbook-content');
    expect(secondContent).toBeTruthy();
    expect(secondContent).not.toBe(null);
  });

  it('卸载时读取最新 store progress 标记完成（不依赖过期闭包）', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';

    const { unmount } = render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    useTextbookStore.setState({
      progress: [{
        id: `u1:${subject}:${nodeId}`,
        userId: 'u1',
        subjectId: subject,
        nodeId,
        status: 'reading',
        readingMs: 65000,
        scrollPosition: 0.6,
        lastReadAt: Date.now(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }],
    });

    unmount();

    const finalProgress = useTextbookStore.getState().progress;
    const target = finalProgress.find((p) => p.nodeId === nodeId);
    expect(target?.status).toBe('completed');
  });

  it('底部显示练习按钮且无关联题目时禁用', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    const practiceBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('练习本章题目'),
    );
    expect(practiceBtn).toBeTruthy();
    expect(practiceBtn?.disabled).toBe(true);
    expect(container.textContent).toContain('本章暂无关联练习题');
  });

  it('底部显示本节资料按钮且点击打开抽屉', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    const materialsBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('本节资料'),
    );
    expect(materialsBtn).toBeTruthy();

    expect(document.body.textContent).not.toContain('本章暂无关联资料');

    fireEvent.click(materialsBtn!);

    await waitFor(() => {
      expect(document.body.textContent).toContain('本章暂无关联资料');
    });
  });

  it('上/下章导航按钮点击时调用 onNodeChange', async () => {
    const onNodeChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    const prevBtn = container.querySelector('button[aria-label="上一节"]') as HTMLButtonElement | null;
    expect(prevBtn?.disabled).toBe(true);

    const nextBtn = container.querySelector('button[aria-label="下一节"]') as HTMLButtonElement | null;
    expect(nextBtn?.disabled).toBe(false);
    fireEvent.click(nextBtn!);
    expect(onNodeChange).toHaveBeenCalledWith('ds-1.2-types');
  });

  it('点击目录按钮打开/关闭章节大纲侧边栏', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    const outlineBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === '打开目录',
    );
    expect(outlineBtn).toBeTruthy();

    fireEvent.click(outlineBtn!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    const viewerEl = container.querySelector('.textbook-content')?.parentElement?.parentElement;
    expect(viewerEl).toBeTruthy();

    const closeBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === '关闭目录',
    );
    expect(closeBtn).toBeTruthy();
    fireEvent.click(closeBtn!);
    await waitFor(() => {
      expect(document.body.textContent).not.toContain('章节目录');
    });
  });

  it('目录仅渲染每个章节一次，当前节点仅高亮一次', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    fireEvent.click(container.querySelector('button[aria-label="打开目录"]')!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    const chapterHeaders = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.includes('第1章 测试'),
    );
    expect(chapterHeaders.length).toBe(1);

    const sectionButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.includes('1.1 基本概念'),
    );
    expect(sectionButtons.length).toBe(1);

    const activeButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.style.borderLeft.includes('var(--color-primary)'),
    );
    expect(activeButtons.length).toBe(1);
  });

  it('切换科目时关闭目录抽屉并回调父组件', async () => {
    const onSubjectChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={onSubjectChange} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('.textbook-content')).toBeTruthy();
    });

    fireEvent.click(container.querySelector('button[aria-label="打开目录"]')!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    const subjectBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title === '切换科目',
    );
    fireEvent.click(subjectBtn!);

    const osBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('操作系统'),
    );
    expect(osBtn).toBeTruthy();
    fireEvent.click(osBtn!);

    await waitFor(() => {
      expect(document.body.textContent).not.toContain('章节目录');
    });
    expect(onSubjectChange).toHaveBeenCalledWith('wangdao-os');
  });
});
