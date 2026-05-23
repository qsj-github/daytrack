export interface SubjectEntry {
  id: string;
  name: string;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
}

export const TEXTBOOK_SUBJECTS: SubjectEntry[] = [
  { id: 'wangdao-structures',     name: '王道·数据结构',           file: () => import('./2025王道数据结构(OCR)11_exam.json') },
  { id: 'wangdao-organization',   name: '王道·计算机组成原理',     file: () => import('./2025王道计算机组成原理(OCR)_exam.json') },
  { id: 'wangdao-network',        name: '王道·计算机网络',         file: () => import('./2025王道计算机网络_exam.json') },
  { id: 'wangdao-os',             name: '王道·操作系统',           file: () => import('./2025王道操作系统(OCR)_exam.json') },
];

export const EXAM_YEARS: number[] = [];
