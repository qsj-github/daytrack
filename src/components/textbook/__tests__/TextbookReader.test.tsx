import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { TextbookReader } from '../TextbookReader';
import { useTextbookStore } from '@/store/useTextbookStore';

// 提升 store 引用和测试章节数据，供 mock 内部使用（vi.mock 工厂被提升到文件顶部）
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
      // 同步到 store，模拟真实行为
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
  getNodePdfLocation: (_subject: string, nodeId: string) => {
    if (nodeId === 'ds-1.1-concept') return { pdfIndex: 0, page: 1 };
    if (nodeId === 'ds-1.2-types') return { pdfIndex: 0, page: 6 };
    return undefined;
  },
  getPdfUrl: (_subject: string) => '/data/textbooks/数据结构.pdf',
}));

// mock react-router-dom 的 Link（ChapterMaterialsDrawer 内部使用）
vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
}));

// mock fetch：PDF 预下载返回空 blob，避免测试环境发起真实网络请求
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
    // 把 storeRef 指向真实的 useTextbookStore，让 mock 内部能同步状态
    storeRef.getState = useTextbookStore.getState.bind(useTextbookStore);
    storeRef.setState = useTextbookStore.setState.bind(useTextbookStore) as unknown as (s: { progress: Array<{ id: string }> }) => void;
    vi.clearAllMocks();
  });

  it('未选章节时显示空状态提示', () => {
    render(
      <TextbookReader subject="wangdao-structures" nodeId={null} onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    expect(document.body.textContent).toContain('暂无章节可学习');
  });

  it('顶部条始终可见（不随鼠标位置隐藏），确保科目切换入口可发现', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const header = container.querySelector('header');
    expect(header).toBeTruthy();
    // header 不应包含隐藏类（auto-hide 已移除，确保科目切换器始终可见）
    expect(header?.className).not.toContain('-translate-y-full');
    // 科目切换器 button 应在 DOM 中（用户可点击切换科目）
    const subjectBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title === '切换科目',
    );
    expect(subjectBtn).toBeTruthy();
  });

  it('选中章节时渲染 PDF iframe 且 src 包含正确文件', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe');
      expect(iframe).toBeTruthy();
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.src).toContain('/pdfjs-viewer/web/viewer.html');
    expect(iframe.src).toContain(encodeURIComponent('/data/textbooks/数据结构.pdf'));
    // viewerSrc 初始 page=1，iframe 加载完成后通过 hash 更新到目标页码（jsdom 无法模拟跨域 hash 操作）
    expect(iframe.src).toContain('#page=1');
  });

  it('同科目章节切换不重建 iframe（避免重复 PDF 请求），key 保持一致', async () => {
    const onNodeChange = vi.fn();
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const firstIframe = container.querySelector('iframe');

    // 切到 1.2 节，同科目应复用 iframe（key 不变，src 不变）
    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    // iframe 不应被重建（同一 DOM 元素引用）
    const secondIframe = container.querySelector('iframe');
    expect(secondIframe).toBe(firstIframe);
  });

  it('卸载时读取最新 store progress 标记完成（不依赖过期闭包）', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';

    // 1. 渲染组件（progress 此时为空，闭包捕获空数组）
    const { unmount } = render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    // 2. 模拟 markAsReading 累加 readingMs 到 65 秒（超过 60s 阈值）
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

    // 3. 卸载应触发 markAsCompletedIfEligible，读取最新 store progress
    unmount();

    // 验证：状态被标记为 completed（readingMs=65000 > 60000 阈值）
    const finalProgress = useTextbookStore.getState().progress;
    const target = finalProgress.find((p) => p.nodeId === nodeId);
    expect(target?.status).toBe('completed');
  });

  it('底部显示练习按钮且无关联题目时禁用', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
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
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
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

  it('上/下章导航按钮点击时调用 onNodeChange', async () => {
    const onNodeChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={onNodeChange} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // ds-1.1-concept 是第一节，上一节应禁用
    const prevBtn = container.querySelector('button[aria-label="上一节"]') as HTMLButtonElement | null;
    expect(prevBtn?.disabled).toBe(true);

    // 下一节应可用，点击应调用 onNodeChange
    const nextBtn = container.querySelector('button[aria-label="下一节"]') as HTMLButtonElement | null;
    expect(nextBtn?.disabled).toBe(false);
    fireEvent.click(nextBtn!);
    expect(onNodeChange).toHaveBeenCalledWith('ds-1.2-types');
  });

  it('点击目录按钮打开/关闭章节大纲侧边栏', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    const outlineBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === '打开目录',
    );
    expect(outlineBtn).toBeTruthy();

    // 打开目录
    fireEvent.click(outlineBtn!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    // iframe 应让出左侧 288px
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.style.left).toBe('288px');

    // 关闭目录
    const closeBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === '关闭目录',
    );
    expect(closeBtn).toBeTruthy();
    fireEvent.click(closeBtn!);
    await waitFor(() => {
      expect(document.body.textContent).not.toContain('章节目录');
    });
    expect(iframe.style.left).toBe('0px');
  });

  it('目录仅渲染每个章节一次，当前节点仅高亮一次', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    fireEvent.click(container.querySelector('button[aria-label="打开目录"]')!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    // 测试章节节点按主章只渲染一次（mock 中仅第 1 章）
    const chapterHeaders = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.includes('第1章 测试'),
    );
    expect(chapterHeaders.length).toBe(1);

    // 测试小节节点只渲染一次
    const sectionButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.includes('1.1 基本概念'),
    );
    expect(sectionButtons.length).toBe(1);

    // 当前激活小节仅 1 个高亮边框
    const activeButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.style.borderLeft.includes('var(--color-primary)'),
    );
    expect(activeButtons.length).toBe(1);
  });

  it('切换科目时关闭目录抽屉并回调父组件', async () => {
    const onSubjectChange = vi.fn();
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={onSubjectChange} onNodeChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // 打开目录
    fireEvent.click(container.querySelector('button[aria-label="打开目录"]')!);
    await waitFor(() => {
      expect(document.body.textContent).toContain('章节目录');
    });

    // 打开科目下拉
    const subjectBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title === '切换科目',
    );
    fireEvent.click(subjectBtn!);

    // 点击操作系统
    const osBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('操作系统'),
    );
    expect(osBtn).toBeTruthy();
    fireEvent.click(osBtn!);

    // 目录应关闭且回调切换科目
    await waitFor(() => {
      expect(document.body.textContent).not.toContain('章节目录');
    });
    expect(onSubjectChange).toHaveBeenCalledWith('wangdao-os');
  });
});
