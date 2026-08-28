/** Fisher-Yates 洗牌（原地 + 返回新数组） */
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const vi = a[i];
    const vj = a[j];
    if (vi === undefined || vj === undefined) continue;
    a[i] = vj;
    a[j] = vi;
  }
  return a;
}

/** 从数组中随机取 n 个元素 */
export function sample<T>(arr: T[], n: number): T[] {
  return shuffle(arr).slice(0, n);
}
