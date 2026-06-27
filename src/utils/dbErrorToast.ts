import toast from 'react-hot-toast';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withDbError<T extends (...args: any[]) => Promise<any>>(fn: T): T {
  return (async (...args: Parameters<T>): Promise<ReturnType<T>> => {
    try {
      return await fn(...args);
    } catch (err) {
      console.error('[DB Error]', err);
      toast.error('数据保存失败，请检查浏览器存储权限');
      throw err;
    }
  }) as T;
}