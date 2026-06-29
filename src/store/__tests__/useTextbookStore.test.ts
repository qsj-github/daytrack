import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useTextbookStore } from '../useTextbookStore';
import { db } from '@/lib/db';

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
    (textbookService.getProgress as any).mockResolvedValue(mockProgress);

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
    (textbookService.upsertProgress as any).mockResolvedValue(undefined);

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
});
