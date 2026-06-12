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

export interface ExamEntry {
  id: string;
  name: string;
  year: number;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
}

export const EXAM_SUBJECTS: ExamEntry[] = [
  { id: 'exam-408-2021', name: '2021年计算机统考真题及解析', year: 2021, file: () => import('./2021年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2022', name: '2022年计算机统考真题及解析', year: 2022, file: () => import('./2022年计算机统考真题及解析_exam.json') },
  { id: 'exam-math2-2020', name: '2020年考研数学（二）真题', year: 2020, file: () => import('./2020年考研数学（二）真题_exam.json') },
  // 2020数学二解析_exam.json 为空文件（0题），暂不注册
];

export const EXAM_YEARS: number[] = [2020, 2021, 2022];
