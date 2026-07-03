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
  DATA_STRUCTURES_CHAPTERS: testChapters,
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
  getPdfUrlByIndex: (_pdfIndex: number) => '/data/textbooks/数据结构.pdf',
}));

// mock react-router-dom 的 Link（ChapterMaterialsDrawer 内部使用）
vi.mock('react-router-dom', () => ({
  Link: ({ children, to, onClick }: { children: React.ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={(e) => { e.preventDefault(); onClick?.(); }} data-to={to}>
      {children}
    </a>
  ),
}));

describe('TextbookReader', () => {
  beforeEach(() => {
    useTextbookStore.setState({
      activeSubject: 'wangdao-structures',
      activeNodeId: null,
      progress: [],
      isLoading: false,
    });
    // 把 storeRef 指向真实的 useTextbookStore，让 mock 内部能同步状态
    storeRef.getState = useTextbookStore.getState.bind(useTextbookStore);
    storeRef.setState = useTextbookStore.setState.bind(useTextbookStore) as unknown as (s: { progress: Array<{ id: string }> }) => void;
    vi.clearAllMocks();
  });

  it('未选章节时显示引导提示', () => {
    render(
      <TextbookReader subject="wangdao-structures" nodeId={null} onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
    );

    expect(document.body.textContent).toContain('请从左侧大纲选择章节开始学习');
  });

  it('选中章节时渲染 PDF iframe 且 src 包含正确页码', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe');
      expect(iframe).toBeTruthy();
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.src).toContain('/pdfjs-viewer/web/viewer.html');
    expect(iframe.src).toContain(encodeURIComponent('/data/textbooks/数据结构.pdf'));
    expect(iframe.src).toContain('#page=1');
  });

  it('章节切换时 iframe src 的页码跟随变化', async () => {
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // 切到 1.2 节，页码应变为 6
    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe') as HTMLIFrameElement;
      expect(iframe.src).toContain('#page=6');
    });
  });

  it('卸载时读取最新 store progress 标记完成（不依赖过期闭包）', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';

    // 1. 渲染组件（progress 此时为空，闭包捕获空数组）
    const { unmount } = render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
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
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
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
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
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

  it('上/下章导航按钮正常工作', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} onSubjectChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // ds-1.1-concept 是第一节，上一节应禁用（顶部条默认隐藏，用 aria-label 查找）
    const prevBtn = container.querySelector('button[aria-label="上一节"]') as HTMLButtonElement | null;
    expect(prevBtn?.disabled).toBe(true);

    // 下一节应可用
    const nextBtn = container.querySelector('button[aria-label="下一节"]') as HTMLButtonElement | null;
    expect(nextBtn?.disabled).toBe(false);
  });
});
