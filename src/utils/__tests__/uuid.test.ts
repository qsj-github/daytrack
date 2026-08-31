import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeId } from '../uuid';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fakeGetRandomValues(arr: Uint8Array): Uint8Array {
  for (let i = 0; i < arr.length; i++) {
    arr[i] = Math.floor(Math.random() * 256);
  }
  return arr;
}

describe('safeId', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('优先使用 crypto.randomUUID', () => {
    expect(safeId()).toMatch(UUID_V4_RE);
  });

  it('无 randomUUID 时用 getRandomValues 拼 v4', () => {
    vi.stubGlobal('crypto', { getRandomValues: fakeGetRandomValues });
    expect(safeId()).toMatch(UUID_V4_RE);
  });

  it('完全无 crypto 时兜底生成非空字符串', () => {
    vi.stubGlobal('crypto', undefined);
    const id = safeId();
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
    expect(id).not.toMatch(UUID_V4_RE);
  });

  it('randomUUID 抛异常时降级到 getRandomValues', () => {
    vi.stubGlobal('crypto', {
      randomUUID: () => {
        throw new TypeError('secure context required');
      },
      getRandomValues: fakeGetRandomValues,
    });
    expect(safeId()).toMatch(UUID_V4_RE);
  });

  it('批量生成唯一', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => safeId()));
    expect(ids.size).toBe(1000);
  });
});
