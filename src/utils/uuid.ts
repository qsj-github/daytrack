/**
 * 安全的 UUID 生成工具。
 *
 * crypto.randomUUID 仅在安全上下文(HTTPS / localhost)可用,局域网 HTTP 部署或
 * 旧浏览器上直接调用会抛 TypeError,导致答题、建卡等所有写库操作整体失败。
 * 逐级降级:randomUUID → getRandomValues 手工拼 RFC4122 v4 → 时间戳+随机数兜底
 * (getRandomValues 在非安全上下文同样可用)。
 */
interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

export function safeId(): string {
  const c: CryptoLike | undefined =
    typeof crypto !== 'undefined' ? (crypto as CryptoLike) : undefined;

  if (c && typeof c.randomUUID === 'function') {
    try {
      return c.randomUUID();
    } catch {
      // fall through
    }
  }

  if (c && typeof c.getRandomValues === 'function') {
    try {
      const bytes = new Uint8Array(16);
      c.getRandomValues(bytes);
      // noUncheckedIndexedAccess 下索引访问可能为 undefined,用 ?? 归零
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40; // version 4
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10xx
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    } catch {
      // fall through
    }
  }

  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-${Math.random().toString(16).slice(2, 10)}`;
}
