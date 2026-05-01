import type { PracticeQuestion } from '../../types';

export interface SubjectEntry {
  id: string;
  name: string;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
}

export const TEXTBOOK_SUBJECTS: SubjectEntry[] = [
  { id: 'data-structure',         name: '数据结构',     file: () => import('./textbook-ds.json') },
  { id: 'operating-system',       name: '操作系统',     file: () => import('./textbook-os.json') },
  { id: 'computer-organization',  name: '计算机组成原理',file: () => import('./textbook-co.json') },
  { id: 'computer-network',       name: '计算机网络',   file: () => import('./textbook-cn.json') },
];

export const EXAM_YEARS: number[] = [];
