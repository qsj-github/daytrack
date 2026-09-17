import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { TextbookReader } from '../TextbookReader';
import { useTextbookStore } from '@/store/useTextbookStore';

const { storeRef, testChapters } = vi.hoisted(() => ({
  storeRef: {} as { getState: () => { progress: { id: string }[] }; setState: (s: { progress: { id: string }[] }) => void },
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
  getSectionPageRange: (_subject: string, nodeId: string) => {
    if (nodeId === 'ds-1.1-concept') return { pdfIndex: 0, startPage: 1, endPage: 5 };
    if (nodeId === 'ds-1.2-types') return { pdfIndex: 0, startPage: 6, endPage: 10 };
    return undefined;
  },
  getPdfUrl: (_subject: string) => '/data/textbooks/数据结构.pdf',
  getPdfFileName: (_subject: string) => '数据结构.pdf',
}));

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

describe('TextbookReader', () => {
  beforeEach(() => {
    useTextbookStore.setState({
      activeNodeId: null,
      progress: [],
    });
    storeRef.getState = useTextbookStore.getState.bind(useTextbookStore);
    storeRef.setState = useTextbookStore.setState.bind(useTextbookStore) as unknown as (s: { progress: { id: string }[] }) => void;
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
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const header = container.querySelector('header');
    expect(header).toBeTruthy();
    expect(header?.className).not.toContain('-translate-y-full');
    const subjectBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title === '切换科目',
    );
    expect(subjectBtn).toBeTruthy();
  });

  it('选中章节时渲染 PDF iframe（指向 PDF.js viewer）', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe');
      expect(iframe).toBeTruthy();
      // iframe src 应指向 pdfjs-viewer 且 file 参数含 PDF 路径
      expect(iframe?.getAttribute('src')).toContain('/pdfjs-viewer/web/viewer.html');
      expect(iframe?.getAttribute('src')).toContain('file=');
    });
  });

  it('iframe src 由 buildPdfViewerSrc 生成（中文文件名被 URL 编码）', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      const src = container.querySelector('iframe')?.getAttribute('src') ?? '';
      // mock getPdfUrl 返回 /data/textbooks/数据结构.pdf，应被整体编码
      expect(src).toContain('/pdfjs-viewer/web/viewer.html?file=%2Fdata%2Ftextbooks%2F%E6%95%B0%E6%8D%AE%E7%BB%93%E6%9E%84.pdf');
      expect(src).toContain('#page=1&zoom=page-fit&pagemode=none');
    });
  });

  it('同科目章节切换不重建 iframe（key 保持一致）', async () => {
    const onNodeChange = vi.fn();
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const firstIframe = container.querySelector('iframe');
    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    const secondIframe = container.querySelector('iframe');
    expect(secondIframe).toBeTruthy();
    // 同科目切换，iframe key 不变，应为同一元素
    expect(secondIframe).toBe(firstIframe);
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
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const practiceBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('练习本章题目'),
    );
    expect(practiceBtn).toBeTruthy();
    expect(practiceBtn?.disabled).toBe(true);
  });

  it('底部显示本节资料按钮且点击打开抽屉', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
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

  it('上/下节导航按钮点击时调用 onNodeChange', async () => {
    const onNodeChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const prevBtn = container.querySelector('button[aria-label="上一节"]') as HTMLButtonElement | null;
    expect(prevBtn?.disabled).toBe(true);

    const nextBtn = container.querySelector('button[aria-label="下一节"]') as HTMLButtonElement | null;
    expect(nextBtn?.disabled).toBe(false);
    fireEvent.click(nextBtn!);
    expect(onNodeChange).toHaveBeenCalledWith('ds-1.2-types');
  });

  it('切换科目时回调父组件', async () => {
    const onSubjectChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={onSubjectChange} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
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

    expect(onSubjectChange).toHaveBeenCalledWith('wangdao-os');
  });

  it('header 显示当前章节的目标页码', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // ds-1.2-types 的 getNodePdfLocation 返回 page: 6
    expect(container.textContent).toContain('第 6 页');
  });

  it('PDF 探测 404 时显示放置指引而非 iframe', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain('未检测到教材 PDF');
    });
    expect(container.textContent).toContain('数据结构.pdf');
    expect(container.textContent).toContain('VITE_PDF_BASE_URL');
    expect(container.querySelector('iframe')).toBeFalsy();
    vi.unstubAllGlobals();
  });

  it('目录抽屉列出章节，点击小节回调 onNodeChange 并关闭', async () => {
    const onNodeChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // 打开目录
    const catalogBtn = container.querySelector('button[aria-label="章节目录"]') as HTMLButtonElement;
    expect(catalogBtn).toBeTruthy();
    fireEvent.click(catalogBtn);

    await waitFor(() => {
      expect(container.querySelector('aside[aria-label="教材章节目录"]')).toBeTruthy();
    });
    // 当前章自动展开，可见当前小节
    expect(container.textContent).toContain('第1章 测试');
    expect(container.textContent).toContain('1.1');

    // 点击另一小节 → 回调并关闭抽屉
    const target = Array.from(container.querySelectorAll('aside button')).find(
      (b) => b.textContent?.includes('1.2'),
    );
    expect(target).toBeTruthy();
    fireEvent.click(target!);

    await waitFor(() => {
      expect(onNodeChange).toHaveBeenCalledWith('ds-1.2-types');
      expect(container.querySelector('aside[aria-label="教材章节目录"]')).toBeFalsy();
    });
  });
});
