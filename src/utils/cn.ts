import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * 合并 Tailwind CSS 类名
 * 用法：cn('px-4', 'py-2', 'bg-red-100', 'bg-blue-100') → 后面的类会覆盖前面的
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
