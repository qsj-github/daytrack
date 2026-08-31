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
    const id1 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' });
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' });
    expect(id2).toBe(id1);
    expect(getQueueStats().pending).toBe(1);
  });

  it('不同 recordId 各自入队', async () => {
    const id1 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' });
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r2' });
    expect(id2).not.toBe(id1);
    expect(getQueueStats().pending).toBe(2);
  });

  it('同 recordId 不同 type 不去重(语义不同的请求)', async () => {
    const id1 = await enqueueAiRequest('explanation', { recordId: 'r1' });
    const id2 = await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' });
    expect(id2).not.toBe(id1);
    expect(getQueueStats().pending).toBe(2);
  });

  it('handler 连续失败 3 次后 status=failed', async () => {
    await enqueueAiRequest('errorGeneDiagnosis', { recordId: 'r1' });
    const handler = vi.fn().mockRejectedValue(new Error('boom'));

    await processQueue(handler);
    expect(getQueueStats().failed).toBe(0); // retries=1 → 回 pending 重试
    expect(getQueueStats().pending).toBe(1);

    await processQueue(handler);
    expect(getQueueStats().failed).toBe(0); // retries=2 → 回 pending 重试

    await processQueue(handler);
    expect(getQueueStats().failed).toBe(1); // retries=3 ≥ MAX_RETRIES → failed
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it('handler 成功后请求出队(不再计入 stats)', async () => {
    await enqueueAiRequest('explanation', { recordId: 'r1', foo: 'bar' });
    const handler = vi.fn().mockResolvedValue({ ok: true });

    const processed = await processQueue(handler);

    expect(handler).toHaveBeenCalledWith('explanation', { recordId: 'r1', foo: 'bar' });
    expect(processed).toHaveLength(1);
    expect(getQueueStats().pending).toBe(0);
    expect(getQueueStats().failed).toBe(0);
  });
});
