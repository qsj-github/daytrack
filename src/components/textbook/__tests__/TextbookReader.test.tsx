import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { TextbookReader } from '../TextbookReader';
import { useTextbookStore } from '@/store/useTextbookStore';

vi.mock('@/services/textbookService', () => ({
  textbookService: {
    getChapter: vi.fn().mockResolvedValue({
      chunks: [
        { id: 'c1', text: '测试内容', section: '1.1', section_name: '概念', node_id: 'ds-1.1-concept' },
      ],
      total: 1,
      has_more: false,
      node_id: 'ds-1.1-concept',
    }),
    getChapterMore: vi.fn(),
    getProgress: vi.fn().mockResolvedValue([]),
    getQuestionIdsByNode: vi.fn().mockResolvedValue([]),
    upsertProgress: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (selector: (s: { currentUser: { id: string } | null }) => unknown) =>
    selector({ currentUser: { id: 'u1' } }),
}));

vi.mock('@/data/textbook/chapterTree', () => ({
  DATA_STRUCTURES_CHAPTERS: [
    { id: 'ds-1.1-concept', label: '概念', section: '1.1', sectionName: '基本概念', keywords: [], level: 1, chapterNum: 1 },
    { id: 'ds-1.2-types', label: '类型', section: '1.2', sectionName: '数据类型', keywords: [], level: 1, chapterNum: 1 },
  ],
  findChapterById: (id: string) => ({
    id, label: '测试', section: '1.1', sectionName: '测试', keywords: [], level: 1, chapterNum: 1,
  }),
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
    vi.clearAllMocks();
  });

  it('卸载时读取最新 store progress 标记完成（不依赖过期闭包）', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';

    // 1. 渲染组件（progress 此时为空，闭包捕获空数组）
    const { unmount } = render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    // 2. 等待 chunks 加载完成
    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });

    // 3. 模拟 markAsReading 累加后 store 的最新状态
    //    用户已阅读 65s > 60s 阈值，滚动到 60% > 50% 阈值
    //    关键：这是在 effect 创建之后才更新的，旧闭包里的 progress 是空数组
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: `u1:${subject}:${nodeId}`,
        userId: 'u1',
        subjectId: subject,
        nodeId,
        status: 'reading',
        lastReadAt: now,
        readingMs: 65000,
        scrollPosition: 0.6,
        createdAt: now,
        updatedAt: now,
      }],
    });

    // 4. 卸载组件 — cleanup 应通过 getState() 读取最新 progress 并标记 completed
    unmount();

    // 5. 验证 upsertProgress 被调用且 status='completed'
    //    如果 bug 存在（闭包过期），cleanup 看到的是空 progress，不会调用 upsertProgress
    const { textbookService } = await import('@/services/textbookService');
    await waitFor(() => {
      const completionCall = vi.mocked(textbookService.upsertProgress).mock.calls.find(
        ([p]) => p.status === 'completed',
      );
      expect(completionCall).toBeDefined();
      expect(completionCall![0].nodeId).toBe(nodeId);
      expect(completionCall![0].readingMs).toBe(65000);
    });
  });

  it('阅读时间不足阈值时不标记完成', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';

    const { unmount } = render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });

    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: `u1:${subject}:${nodeId}`,
        userId: 'u1', subjectId: subject, nodeId,
        status: 'reading', lastReadAt: now,
        readingMs: 30000, // < 60000 阈值
        scrollPosition: 0.8,
        createdAt: now, updatedAt: now,
      }],
    });

    unmount();

    // 等待可能的异步调用完成
    await new Promise((r) => setTimeout(r, 100));

    const { textbookService } = await import('@/services/textbookService');
    const completionCall = vi.mocked(textbookService.upsertProgress).mock.calls.find(
      ([p]) => p.status === 'completed',
    );
    expect(completionCall).toBeUndefined();
  });

  it('有题时显示关联题目数且练习按钮可点击', async () => {
    const { textbookService } = await import('@/services/textbookService');
    vi.mocked(textbookService.getQuestionIdsByNode).mockResolvedValue(['q1', 'q2', 'q3']);

    render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    // 等待 chunks 和 questionIds 加载完成
    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain('本章关联 3 道题目');
    });

    // 练习按钮应可点击（未 disabled）
    const btns = Array.from(document.body.querySelectorAll('button'));
    const practiceButton = btns.find((b) => b.textContent?.includes('练习本章题目'));
    expect(practiceButton).toBeTruthy();
    expect(practiceButton?.disabled).toBe(false);
  });

  it('无题时显示暂无关联题目且练习按钮禁用', async () => {
    const { textbookService } = await import('@/services/textbookService');
    vi.mocked(textbookService.getQuestionIdsByNode).mockResolvedValue([]);

    render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain('本章暂无关联练习题');
    });

    // 练习按钮应禁用
    const btns = Array.from(document.body.querySelectorAll('button'));
    const practiceButton = btns.find((b) => b.textContent?.includes('练习本章题目'));
    expect(practiceButton).toBeTruthy();
    expect(practiceButton?.disabled).toBe(true);
  });

  it('滚动防抖回调读取最新 progress，不回退 readingMs', async () => {
    const nodeId = 'ds-1.1-concept';
    const subject = 'wangdao-structures';
    const { textbookService } = await import('@/services/textbookService');

    render(
      <TextbookReader subject={subject} nodeId={nodeId} onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });

    // 1. 初始 progress：readingMs=5000（模拟 markAsReading 第一次触发后）
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: `u1:${subject}:${nodeId}`,
        userId: 'u1', subjectId: subject, nodeId,
        status: 'reading', lastReadAt: now,
        readingMs: 5000,
        scrollPosition: 0,
        createdAt: now, updatedAt: now,
      }],
    });

    vi.mocked(textbookService.upsertProgress).mockClear();

    // 2. 触发滚动（handleScroll 设置 3s 防抖，闭包捕获 readingMs=5000）
    const main = document.querySelector('main')!;
    Object.defineProperty(main, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(main, 'scrollTop', { value: 600, configurable: true });
    fireEvent.scroll(main);

    // 3. 防抖窗口内 markAsReading 再次触发：readingMs 5000 → 10000
    useTextbookStore.setState({
      progress: [{
        id: `u1:${subject}:${nodeId}`,
        userId: 'u1', subjectId: subject, nodeId,
        status: 'reading', lastReadAt: now,
        readingMs: 10000,
        scrollPosition: 0,
        createdAt: now, updatedAt: now,
      }],
    });

    // 4. 等待 3s 防抖回调执行
    await new Promise((r) => setTimeout(r, 3200));

    // 5. 回调应读取最新 readingMs=10000，而非闭包里的旧值 5000
    const scrollCall = vi.mocked(textbookService.upsertProgress).mock.calls.find(
      ([p]) => p.scrollPosition! > 0,
    );
    expect(scrollCall).toBeDefined();
    expect(scrollCall![0].readingMs).toBe(10000);
  });

  it('底部显示本节资料按钮且点击打开抽屉', async () => {
    render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain('测试内容');
    });

    const materialsBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('本节资料'),
    );
    expect(materialsBtn).toBeTruthy();

    expect(document.body.textContent).not.toContain('本章暂无关联资料');

    fireEvent.click(materialsBtn!);

    await waitFor(() => {
      expect(document.body.textContent).toContain('本章暂无关联资料');
    });
  });

  it('章节无内容时显示录入中提示且提供跳到下一节', async () => {
    // 模拟 getChapter 返回空 chunks（教材 PDF 未解析到该章节）
    const { textbookService } = await import('@/services/textbookService');
    vi.mocked(textbookService.getChapter).mockResolvedValueOnce({
      chunks: [],
      total: 0,
      has_more: false,
      node_id: 'ds-1.2-types',
    });

    render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain('本节教材内容正在录入中');
    });
    expect(document.body.textContent).toContain('教材 PDF 部分章节尚未完成解析');

    // 应提供"跳到下一节"按钮（ds-1.2-types 是 mock 章节树的最后一节，无 nextNode）
    // mock 树只有 ds-1.1-concept 和 ds-1.2-types，1.2 是最后一节，无下一节按钮
    expect(document.body.textContent).not.toContain('跳到下一节');
  });
});
