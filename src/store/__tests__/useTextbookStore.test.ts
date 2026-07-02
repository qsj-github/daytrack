import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useTextbookStore } from '../useTextbookStore';

vi.mock('@/services/textbookService', () => ({
  textbookService: {
    getProgress: vi.fn(),
    upsertProgress: vi.fn(),
  },
}));

import { textbookService } from '@/services/textbookService';

describe('useTextbookStore', () => {
  beforeEach(() => {
    useTextbookStore.setState({
      activeSubject: 'wangdao-structures',
      activeNodeId: null,
      progress: [],
      isLoading: false,
    });
    vi.clearAllMocks();
  });

  it('setActiveSubject 同时清空 activeNodeId', () => {
    useTextbookStore.getState().setActiveNodeId('ds-1.1-concept');
    useTextbookStore.getState().setActiveSubject('wangdao-os');
    expect(useTextbookStore.getState().activeSubject).toBe('wangdao-os');
    expect(useTextbookStore.getState().activeNodeId).toBeNull();
  });

  it('loadProgress 调用 service 并更新 state', async () => {
    const mockProgress = [
      { id: 'u1:sub:node1', userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'reading' as const, lastReadAt: 0, readingMs: 0, scrollPosition: 0,
        createdAt: 0, updatedAt: 0 },
    ];
    vi.mocked(textbookService.getProgress).mockResolvedValue(mockProgress);

    await useTextbookStore.getState().loadProgress('u1', 'sub');

    expect(textbookService.getProgress).toHaveBeenCalledWith('u1', 'sub');
    expect(useTextbookStore.getState().progress).toEqual(mockProgress);
    expect(useTextbookStore.getState().isLoading).toBe(false);
  });

  it('upsertProgress 调用 service 并更新 state', async () => {
    const now = Date.now();
    const p = {
      id: 'u1:sub:node1', userId: 'u1', subjectId: 'sub', nodeId: 'node1',
      status: 'reading' as const, lastReadAt: now, readingMs: 5000,
      scrollPosition: 0.3, createdAt: now, updatedAt: now,
    };
    vi.mocked(textbookService.upsertProgress).mockResolvedValue(undefined);

    await useTextbookStore.getState().upsertProgress(p);

    expect(textbookService.upsertProgress).toHaveBeenCalledWith(p);
    expect(useTextbookStore.getState().progress).toContainEqual(p);
  });

  it('markAsReading 累加 readingMs 并保留 completed 状态', async () => {
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: 'u1:wangdao-structures:ds-1.1-concept',
        userId: 'u1', subjectId: 'wangdao-structures', nodeId: 'ds-1.1-concept',
        status: 'completed', lastReadAt: now - 1000, readingMs: 70000,
        scrollPosition: 0.8, createdAt: now - 1000, updatedAt: now - 1000,
      }],
    });

    await useTextbookStore.getState().markAsReading('u1', 'wangdao-structures', 'ds-1.1-concept');

    const updated = useTextbookStore.getState().progress[0];
    expect(updated.status).toBe('completed'); // 不降级
    expect(updated.readingMs).toBe(75000); // 70000 + 5000
  });

  it('markAsCompletedIfEligible 在阅读 < 60s 时不标记', async () => {
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: 'u1:sub:node1', userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'reading', lastReadAt: now, readingMs: 30000, // < 60000
        scrollPosition: 0.8, createdAt: now, updatedAt: now,
      }],
    });

    await useTextbookStore.getState().markAsCompletedIfEligible('u1', 'sub', 'node1', 30000, 0.8);

    expect(useTextbookStore.getState().progress[0].status).toBe('reading');
  });

  it('markAsCompletedIfEligible 在阅读 >= 60s 且滚动 >= 50% 时标记 completed', async () => {
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: 'u1:sub:node1', userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'reading', lastReadAt: now, readingMs: 70000,
        scrollPosition: 0.3, createdAt: now, updatedAt: now,
      }],
    });

    await useTextbookStore.getState().markAsCompletedIfEligible('u1', 'sub', 'node1', 70000, 0.6);

    expect(useTextbookStore.getState().progress[0].status).toBe('completed');
  });

  it('markAsCompletedIfEligible 在滚动 < 50% 时不标记', async () => {
    const now = Date.now();
    useTextbookStore.setState({
      progress: [{
        id: 'u1:sub:node1', userId: 'u1', subjectId: 'sub', nodeId: 'node1',
        status: 'reading', lastReadAt: now, readingMs: 70000,
        scrollPosition: 0.3, createdAt: now, updatedAt: now,
      }],
    });

    await useTextbookStore.getState().markAsCompletedIfEligible('u1', 'sub', 'node1', 70000, 0.3);

    expect(useTextbookStore.getState().progress[0].status).toBe('reading');
  });

  it('loadProgress 乱序返回时丢弃过期响应，避免进度被错误科目污染', async () => {
    // 模拟快速切换科目：先请求 OS，再请求网络；网络先返回，OS 后返回
    const osProgress = [
      { id: 'u1:wangdao-os:os-1.1', userId: 'u1', subjectId: 'wangdao-os', nodeId: 'os-1.1',
        status: 'reading' as const, lastReadAt: 0, readingMs: 0, scrollPosition: 0,
        createdAt: 0, updatedAt: 0 },
    ];
    const networkProgress = [
      { id: 'u1:wangdao-network:cn-1.1', userId: 'u1', subjectId: 'wangdao-network', nodeId: 'cn-1.1',
        status: 'reading' as const, lastReadAt: 0, readingMs: 0, scrollPosition: 0,
        createdAt: 0, updatedAt: 0 },
    ];

    // 控制 Promise 解析顺序：第一个调用（OS）后 resolve，第二个调用（网络）先 resolve
    let resolveOs: (v: typeof osProgress) => void = () => {};
    let resolveNetwork: (v: typeof networkProgress) => void = () => {};
    const osPromise = new Promise<typeof osProgress>((r) => { resolveOs = r; });
    const networkPromise = new Promise<typeof networkProgress>((r) => { resolveNetwork = r; });

    vi.mocked(textbookService.getProgress)
      .mockReturnValueOnce(osPromise)
      .mockReturnValueOnce(networkPromise);

    // 发起两个并发请求
    const osCall = useTextbookStore.getState().loadProgress('u1', 'wangdao-os');
    const networkCall = useTextbookStore.getState().loadProgress('u1', 'wangdao-network');

    // 网络先返回
    resolveNetwork(networkProgress);
    await networkCall;

    // 此时 store 应为网络进度
    expect(useTextbookStore.getState().progress).toEqual(networkProgress);

    // OS 后返回（乱序）
    resolveOs(osProgress);
    await osCall;

    // store 应仍为网络进度，不被 OS 覆盖
    expect(useTextbookStore.getState().progress).toEqual(networkProgress);
    expect(useTextbookStore.getState().isLoading).toBe(false);
  });
});
