import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearQueue,
  enqueueAiRequest,
  getQueueStats,
  processQueue,
} from '../aiOfflineQueue';

describe('aiOfflineQueue', () => {
  beforeEach(() => {
    clearQueue();
  });

  it('同 (type, recordId) 重复入队去重,返回同一 id', async () => {
    const id1 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' }, 'test-user');
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' }, 'test-user');
    expect(id2).toBe(id1);
    expect(getQueueStats().pending).toBe(1);
  });

  it('不同 recordId 各自入队', async () => {
    const id1 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' }, 'test-user');
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r2' }, 'test-user');
    expect(id2).not.toBe(id1);
    expect(getQueueStats().pending).toBe(2);
  });

  it('同 recordId 不同 type 不去重(语义不同的请求)', async () => {
    const id1 = await enqueueAiRequest('explanation', { recordId: 'r1' }, 'test-user');
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' }, 'test-user');
    expect(id2).not.toBe(id1);
    expect(getQueueStats().pending).toBe(2);
  });

  it('handler 连续失败 3 次后 status=failed', async () => {
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' }, 'test-user');
    const handler = vi.fn().mockRejectedValue(new Error('boom'));

    await processQueue(handler, { userId: 'test-user' });
    expect(getQueueStats().failed).toBe(0); // retries=1 → 回 pending 重试
    expect(getQueueStats().pending).toBe(1);

    await processQueue(handler, { userId: 'test-user' });
    expect(getQueueStats().failed).toBe(0); // retries=2 → 回 pending 重试

    await processQueue(handler, { userId: 'test-user' });
    expect(getQueueStats().failed).toBe(1); // retries=3 ≥ MAX_RETRIES → failed
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it('handler 成功后请求出队(不再计入 stats)', async () => {
    await enqueueAiRequest('explanation', { recordId: 'r1', foo: 'bar' }, 'test-user');
    const handler = vi.fn().mockResolvedValue({ ok: true });

    const processed = await processQueue(handler, { userId: 'test-user' });

    expect(handler).toHaveBeenCalledWith('explanation', { recordId: 'r1', foo: 'bar' });
    expect(processed).toHaveLength(1);
    expect(getQueueStats().pending).toBe(0);
    expect(getQueueStats().failed).toBe(0);
  });
});

// 回归：队列原先无账号概念，A 的诊断条目会在 B 登录后被 B 的会话消费——
// 跨账号回写 A 的记录错因并以 B 的身份生成含 A recordIds 的补弱计划。
// 修复后：入队必填 userId（编译期杜绝漏传），消费时只处理当前会话名下的
// 条目，他人条目延迟保留；修复前入库的无戳遗留条目由消费侧 handler 校验兜底。
describe('aiOfflineQueue 多账号隔离', () => {
  beforeEach(() => {
    clearQueue();
  });

  it('当前用户的条目正常消费', async () => {
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'rB' }, 'userB');
    const handler = vi.fn().mockResolvedValue(true);

    const processed = await processQueue(handler, { userId: 'userB' });

    expect(processed).toHaveLength(1);
    expect(handler).toHaveBeenCalledWith('errorGeneDiagnosis', { recordId: 'rB' });
  });

  it('他账号条目被延迟：不消费、不烧重试、保留在队列', async () => {
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'rA' }, 'userA');
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'rB' }, 'userB');
    const handler = vi.fn().mockResolvedValue(true);

    const processed = await processQueue(handler, { userId: 'userB' });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(processed).toHaveLength(1);
    // A 的条目原样留在队列，等 A 登回后消费
    expect(getQueueStats().pending).toBe(1);
  });

  it('A 登回后其延迟条目被正常消费', async () => {
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'rA' }, 'userA');
    await processQueue(vi.fn().mockResolvedValue(true), { userId: 'userB' });

    const handler = vi.fn().mockResolvedValue(true);
    const processed = await processQueue(handler, { userId: 'userA' });

    expect(processed).toHaveLength(1);
    expect(handler).toHaveBeenCalledWith('errorGeneDiagnosis', { recordId: 'rA' });
    expect(getQueueStats().pending).toBe(0);
  });

  it('遗留条目（无 userId 戳的旧数据）按原样消费（向后兼容，由 handler 校验兜底）', async () => {
    // 直接向 localStorage 写一条无 userId 的旧格式条目
    localStorage.setItem(
      'ai-offline-queue',
      JSON.stringify([
        { id: 'legacy-1', type: 'explanation', payload: { recordId: 'r1' }, createdAt: 1, retries: 0, status: 'pending' },
      ]),
    );
    const handler = vi.fn().mockResolvedValue({ ok: true });

    const processed = await processQueue(handler, { userId: 'anyone' });

    expect(processed).toHaveLength(1);
    expect(getQueueStats().pending).toBe(0);
  });
});
