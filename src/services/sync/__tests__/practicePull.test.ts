import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import type { PracticeRecord, User } from '@/types';
import { getLastPullAt, pullPracticeRecords, pullThrottleWaitMs, __resetPullStateForTests } from '../practicePull';
import { getDeletedRecordIds, recordDeletedRecord } from '../practiceDelete';

const { mockGet, mockDelete } = vi.hoisted(() => ({ mockGet: vi.fn(), mockDelete: vi.fn() }));
vi.mock('@/services/api', () => ({ api: { get: mockGet, delete: mockDelete } }));

const THROTTLE_KEY = 'daytrack-pull-last-at';

function makeLocalRecord(id: string): PracticeRecord {
  return {
    id,
    questionId: 'q-local',
    userId: 'u1',
    userAnswer: '本地作答',
    correctAnswer: 'B',
    isCorrect: false,
    subject: 'os',
    source: 'exam',
    answeredAt: 111,
    reviewedCount: 0,
    syncStatus: 'synced',
  } as unknown as PracticeRecord;
}

function serverRow(id: number, clientId: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    client_id: clientId,
    question_id: `q${id}`,
    subject: 'ds',
    is_correct: false,
    answered_at: 1_700_000_000_000 + id,
    data: { userAnswer: 'A', correctAnswer: 'B', reviewedCount: 2 },
    ...overrides,
  };
}

function login(): void {
  useAuthStore.setState({
    isAuthenticated: true,
    currentUser: { id: 'u1' } as unknown as User,
  });
}

describe('pullPracticeRecords 下行拉取', () => {
  beforeEach(async () => {
    mockGet.mockReset();
    mockDelete.mockReset();
    localStorage.clear();
    await db.practiceRecords.clear();
    await db.errorGenes.clear();
    __resetPullStateForTests();
    login();
  });

  it('本地已存在同 id 记录时跳过，内容不被覆盖', async () => {
    await db.practiceRecords.put(makeLocalRecord('r1'));
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'r1'), serverRow(2, 'r2')],
      has_more: false,
      last_id: 2,
    });

    const inserted = await pullPracticeRecords({ force: true });
    expect(inserted).toBe(1);

    const kept = await db.practiceRecords.get('r1');
    expect(kept?.questionId).toBe('q-local'); // 本地权威，未被服务端 q1 覆盖
    expect(kept?.userAnswer).toBe('本地作答');
    const pulled = await db.practiceRecords.get('r2');
    expect(pulled?.questionId).toBe('q2');
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('拉取记录映射为当前用户且置 synced，data 业务字段正确展开', async () => {
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'srv-1')],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const rec = await db.practiceRecords.get('srv-1');
    expect(rec).toMatchObject({
      id: 'srv-1',
      userId: 'u1',
      syncStatus: 'synced',
      questionId: 'q1',
      subject: 'ds',
      isCorrect: false,
      answeredAt: 1_700_000_000_001,
      userAnswer: 'A',
      correctAnswer: 'B',
      reviewedCount: 2,
    });
  });

  it('data 内残留的 userId/syncStatus 被显式覆盖，不随源设备', async () => {
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'srv-1', {
        data: { userAnswer: 'C', userId: 'other-user', syncStatus: 'pending' },
      })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const rec = await db.practiceRecords.get('srv-1');
    expect(rec?.userId).toBe('u1');
    expect(rec?.syncStatus).toBe('synced');
    expect(rec?.userAnswer).toBe('C');
  });

  it('has_more 翻页至尽头，游标使用服务端 last_id', async () => {
    mockGet
      .mockResolvedValueOnce({
        records: [serverRow(1, 'a1'), serverRow(2, 'a2')],
        has_more: true,
        last_id: 2,
      })
      .mockResolvedValueOnce({
        records: [serverRow(3, 'a3')],
        has_more: false,
        last_id: 3,
      });

    const inserted = await pullPracticeRecords({ force: true });
    expect(inserted).toBe(3);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet.mock.calls[0]?.[0]).toBe('/api/sync/practice?after_id=0&limit=200');
    expect(mockGet.mock.calls[1]?.[0]).toBe('/api/sync/practice?after_id=2&limit=200');
    expect((await db.practiceRecords.toArray()).map(r => r.id).sort()).toEqual(['a1', 'a2', 'a3']);
    expect(localStorage.getItem('daytrack-pull-cursor:u1')).toBe('3'); // 完成后游标落盘
  });

  it('24h 节流：首拉后再次调用被拦，force 绕过节流', async () => {
    mockGet.mockResolvedValue({ records: [serverRow(1, 'a1')], has_more: false, last_id: 1 });

    await pullPracticeRecords({ force: true });
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(THROTTLE_KEY)).toBeTruthy();

    // 节流生效：不发请求
    expect(await pullPracticeRecords()).toBeNull();
    expect(mockGet).toHaveBeenCalledTimes(1);

    // force 绕过：正常拉取
    expect(await pullPracticeRecords({ force: true })).toBe(0); // a1 已存在，新增 0 但正常执行
    expect(mockGet).toHaveBeenCalledTimes(2);

    // 清节流戳后恢复拉取
    localStorage.removeItem(THROTTLE_KEY);
    expect(await pullPracticeRecords()).toBe(0);
    expect(mockGet).toHaveBeenCalledTimes(3);
  });

  it('拉取失败静默容错：不抛异常、已写入页保留、游标保留、节流戳不落盘', async () => {
    mockGet
      .mockResolvedValueOnce({ records: [serverRow(1, 'ok1')], has_more: true, last_id: 1 })
      .mockRejectedValueOnce(Object.assign(new Error('请求失败: 401'), { status: 401 }));

    const result = await pullPracticeRecords({ force: true });
    expect(result).toBeNull(); // 静默返回，不抛
    expect(await db.practiceRecords.get('ok1')).toBeTruthy(); // 已提交页保留
    expect(localStorage.getItem('daytrack-pull-cursor:u1')).toBe('1'); // 游标已推进，可续拉
    expect(localStorage.getItem(THROTTLE_KEY)).toBeNull(); // 可续拉
  });

  it('断点续拉：失败后下轮从游标继续，不重扫历史页', async () => {
    mockGet
      .mockResolvedValueOnce({ records: [serverRow(1, 'ok1')], has_more: true, last_id: 1 })
      .mockRejectedValueOnce(Object.assign(new Error('请求失败: 429'), { status: 429 }));
    expect(await pullPracticeRecords({ force: true })).toBeNull();

    // 下轮：从 after_id=1 续拉，只取新行
    mockGet.mockReset();
    mockGet.mockResolvedValue({ records: [serverRow(2, 'ok2')], has_more: false, last_id: 2 });
    expect(await pullPracticeRecords({ force: true })).toBe(1);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0]?.[0]).toBe('/api/sync/practice?after_id=1&limit=200');
    expect(await db.practiceRecords.get('ok2')).toBeTruthy();
  });

  it('增量拉取：完成后再次拉取从游标开始（不回扫全量）', async () => {
    mockGet
      .mockResolvedValueOnce({ records: [serverRow(1, 'a1')], has_more: true, last_id: 1 })
      .mockResolvedValueOnce({ records: [serverRow(2, 'a2')], has_more: false, last_id: 2 });
    await pullPracticeRecords({ force: true });
    expect(mockGet.mock.calls[0]?.[0]).toBe('/api/sync/practice?after_id=0&limit=200');

    mockGet.mockReset();
    mockGet.mockResolvedValue({ records: [serverRow(3, 'a3')], has_more: false, last_id: 3 });
    expect(await pullPracticeRecords({ force: true })).toBe(1);
    expect(mockGet.mock.calls[0]?.[0]).toBe('/api/sync/practice?after_id=2&limit=200');
  });

  it('速率预算：窗口内已有 10 次请求时需等待最早一次滑出（>1000 条不再撞 429 卡死）', () => {
    const now = 1_000_000;
    // 不足 10 次：直接放行
    expect(pullThrottleWaitMs([now - 5000, now - 3000], now)).toBe(0);
    // 满 10 次：等待最早一次滑出窗口（+50ms 余量）
    const times = Array.from({ length: 10 }, (_, i) => now - 9000 + i * 1000);
    const wait = pullThrottleWaitMs(times, now);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBe(60_000 - (now - times[0]!) + 50);
    // 窗口外的历史请求不计入
    const old = Array.from({ length: 10 }, (_, i) => now - 70_000 + i * 1000);
    expect(pullThrottleWaitMs(old, now)).toBe(0);
  });

  it('未登录或 userId=main 时不发请求', async () => {
    // 未登录
    useAuthStore.setState({ isAuthenticated: false, currentUser: null });
    expect(await pullPracticeRecords({ force: true })).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();

    // userId='main'（未登录期遗留态）
    useAuthStore.setState({
      isAuthenticated: true,
      currentUser: { id: 'main' } as unknown as User,
    });
    expect(await pullPracticeRecords({ force: true })).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('删除墓碑：服务端副本尚未清除时拉取跳过，记录不复活', async () => {
    // 离线场景：DELETE 失败，墓碑保留；服务端仍返回该行
    recordDeletedRecord('u1', 'dead');
    mockDelete.mockRejectedValue(new Error('offline'));
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'dead'), serverRow(2, 'alive')],
      has_more: false,
      last_id: 2,
    });

    expect(await pullPracticeRecords({ force: true })).toBe(1);
    expect(await db.practiceRecords.get('dead')).toBeUndefined(); // 不复活
    expect(await db.practiceRecords.get('alive')).toBeTruthy();
    expect(getDeletedRecordIds('u1')).toEqual(['dead']); // 墓碑保留待重试

    // 服务端副本清除成功后墓碑清空（真实场景此时服务端已无该行）
    mockDelete.mockResolvedValue({ ok: true });
    mockGet.mockResolvedValue({ records: [], has_more: false, last_id: 2 });
    expect(await pullPracticeRecords({ force: true })).toBe(0);
    expect(mockDelete).toHaveBeenCalledWith('/api/sync/practice/dead');
    expect(getDeletedRecordIds('u1')).toEqual([]);
  });

  it('错因标签随行落库，且不残留在记录字段中', async () => {
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'srv-g', {
        data: {
          userAnswer: 'A',
          errorGenes: [
            {
              id: 'srv-g-gene-0', category: 'concept-forgotten', knowledgePoint: '二叉树遍历',
              reason: '混淆三种遍历', confidence: 0.7, suggestion: '对比练习', createdAt: 123,
            },
          ],
        },
      })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });

    const genes = await db.errorGenes.where('recordId').equals('srv-g').toArray();
    expect(genes).toHaveLength(1);
    expect(genes[0]).toMatchObject({
      id: 'srv-g-gene-0',
      recordId: 'srv-g',
      category: 'concept-forgotten',
      knowledgePoint: '二叉树遍历',
      reason: '混淆三种遍历',
      confidence: 0.7,
      suggestion: '对比练习',
      createdAt: 123,
    });
    const rec = await db.practiceRecords.get('srv-g');
    expect((rec as Record<string, unknown> | undefined)?.errorGenes).toBeUndefined();
    expect(rec?.userAnswer).toBe('A'); // 其余 data 字段正常展开
  });

  it('基因逐字段校验：非法条目丢弃、id 回退确定性、confidence 收敛到 0-1', async () => {
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'srv-g2', {
        data: {
          errorGenes: [
            { id: 'keep', category: 'careless', knowledgePoint: '下标越界', confidence: 1.5 },
            { category: 'method', knowledgePoint: '动态规划', confidence: -0.5 }, // 无 id → 回退
            { category: 'not-a-category', knowledgePoint: 'x' },               // 非法类别丢弃
            { category: 'method', knowledgePoint: '   ' },                     // 空知识点丢弃
            'not-an-object',                                                    // 非对象丢弃
          ],
        },
      })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const genes = await db.errorGenes.where('recordId').equals('srv-g2').toArray();
    expect(genes.map(g => g.id).sort()).toEqual(['keep', 'srv-g2-gene-1']);
    expect(genes.find(g => g.id === 'keep')?.confidence).toBe(1);
    expect(genes.find(g => g.id === 'srv-g2-gene-1')?.confidence).toBe(0);
  });

  it('重复拉取不重插基因；本地已有同 id 基因不被覆盖（本地诊断产物优先）', async () => {
    await db.errorGenes.add({
      id: 'srv-g3-gene-0', recordId: 'srv-g3', category: 'careless',
      knowledgePoint: '本地知识点', reason: '', confidence: 1, suggestion: '', createdAt: 1,
    });
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'srv-g3', {
        data: {
          errorGenes: [{
            id: 'srv-g3-gene-0', category: 'concept-forgotten', knowledgePoint: '远端知识点',
            reason: '', confidence: 0.3, suggestion: '', createdAt: 999,
          }],
        },
      })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const genes = await db.errorGenes.where('recordId').equals('srv-g3').toArray();
    expect(genes).toHaveLength(1);
    expect(genes[0]?.knowledgePoint).toBe('本地知识点'); // 未被远端覆盖
  });

  it('getLastPullAt：从未拉取为 null，成功后返回时间戳，失败不落戳', async () => {
    expect(getLastPullAt()).toBeNull();

    mockGet.mockRejectedValueOnce(Object.assign(new Error('请求失败: 500'), { status: 500 }));
    expect(await pullPracticeRecords({ force: true })).toBeNull();
    expect(getLastPullAt()).toBeNull(); // 失败不写新鲜度

    mockGet.mockResolvedValue({ records: [], has_more: false, last_id: 0 });
    await pullPracticeRecords({ force: true });
    expect(getLastPullAt()).toBeGreaterThan(0);
  });

  it('SM-2 跨端收敛：服务端 lastReviewedAt 更新时合并复习字段，其余字段维持本地权威', async () => {
    const local = {
      ...makeLocalRecord('r-sm2'),
      lastReviewedAt: 1_000,
      sm2EfFactor: 2.5,
      sm2Interval: 1,
      sm2Repetitions: 0,
      sm2LastQuality: 3,
      nextReviewAt: 9_000,
      reviewedCount: 0,
    };
    await db.practiceRecords.put(local);
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'r-sm2', {
        data: {
          userAnswer: '远端作答', // 不应覆盖本地
          lastReviewedAt: 2_000,
          sm2EfFactor: 2.8,
          sm2Interval: 15,
          sm2Repetitions: 4,
          sm2LastQuality: 5,
          nextReviewAt: 99_000,
          reviewedCount: 4,
          reviewHistory: [{ at: 2_000, quality: 5, interval: 15 }],
        },
      })],
      has_more: false,
      last_id: 1,
    });

    const inserted = await pullPracticeRecords({ force: true });
    expect(inserted).toBe(0); // 已存在不计数

    const merged = await db.practiceRecords.get('r-sm2');
    expect(merged!.sm2EfFactor).toBe(2.8);
    expect(merged!.sm2Interval).toBe(15);
    expect(merged!.sm2Repetitions).toBe(4);
    expect(merged!.sm2LastQuality).toBe(5);
    expect(merged!.nextReviewAt).toBe(99_000);
    expect(merged!.lastReviewedAt).toBe(2_000);
    expect(merged!.reviewedCount).toBe(4);
    expect(merged!.reviewHistory).toEqual([{ at: 2_000, quality: 5, interval: 15 }]);
    // 本地权威字段不被覆盖；服务端已有该状态，不置 pending
    expect(merged!.userAnswer).toBe('本地作答');
    expect(merged!.questionId).toBe('q-local');
    expect(merged!.syncStatus).toBe('synced');
  });

  it('SM-2 跨端收敛：本地 lastReviewedAt 更新（离线评分）时本地权威胜出', async () => {
    await db.practiceRecords.put({
      ...makeLocalRecord('r-sm2-local-newer'),
      lastReviewedAt: 5_000,
      sm2EfFactor: 2.9,
      sm2Interval: 30,
      sm2Repetitions: 5,
      sm2LastQuality: 5,
      nextReviewAt: 999_000,
      reviewedCount: 5,
      syncStatus: 'pending',
    });
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'r-sm2-local-newer', {
        data: { lastReviewedAt: 2_000, sm2EfFactor: 2.5, nextReviewAt: 1_000, reviewedCount: 1 },
      })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const kept = await db.practiceRecords.get('r-sm2-local-newer');
    expect(kept!.sm2EfFactor).toBe(2.9);
    expect(kept!.nextReviewAt).toBe(999_000);
    expect(kept!.syncStatus).toBe('pending'); // pending 保留，下轮上行 LWW 胜回
  });

  it('SM-2 跨端收敛：服务端无 lastReviewedAt 的普通记录不触发合并（存量行为）', async () => {
    await db.practiceRecords.put({
      ...makeLocalRecord('r-plain'),
      lastReviewedAt: 5_000,
      sm2EfFactor: 2.5,
      nextReviewAt: 8_000,
      reviewedCount: 1,
    });
    mockGet.mockResolvedValue({
      records: [serverRow(1, 'r-plain', { data: { userAnswer: 'X' } })],
      has_more: false,
      last_id: 1,
    });

    await pullPracticeRecords({ force: true });
    const kept = await db.practiceRecords.get('r-plain');
    expect(kept!.sm2EfFactor).toBe(2.5);
    expect(kept!.lastReviewedAt).toBe(5_000);
    expect(kept!.userAnswer).toBe('本地作答');
  });
});
