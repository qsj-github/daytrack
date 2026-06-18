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
  { id: 'wangdao-os-2026',        name: '王道·操作系统(2026新版)', file: () => import('./2026王道操作系统_exam.json') },
];

export interface ExamEntry {
  id: string;
  name: string;
  year: number;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
}

export const EXAM_SUBJECTS: ExamEntry[] = [
  { id: 'exam-408-2009', name: '2009年计算机统考真题及解析', year: 2009, file: () => import('./2009年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2010', name: '2010年计算机统考真题及解析', year: 2010, file: () => import('./2010年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2011', name: '2011年计算机统考真题及解析', year: 2011, file: () => import('./2011年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2012', name: '2012年计算机统考真题及解析', year: 2012, file: () => import('./2012年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2013', name: '2013年计算机统考真题及解析', year: 2013, file: () => import('./2013年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2014', name: '2014年计算机统考真题及解析', year: 2014, file: () => import('./2014年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2015', name: '2015年计算机统考真题及解析', year: 2015, file: () => import('./2015年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2016', name: '2016年计算机统考真题及解析', year: 2016, file: () => import('./2016年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2017', name: '2017年计算机统考真题及解析', year: 2017, file: () => import('./2017年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2018', name: '2018年计算机统考真题及解析', year: 2018, file: () => import('./2018年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2019', name: '2019年计算机统考真题及解析', year: 2019, file: () => import('./2019年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2020', name: '2020年计算机统考真题及解析', year: 2020, file: () => import('./2020年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2021', name: '2021年计算机统考真题及解析', year: 2021, file: () => import('./2021年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2022', name: '2022年计算机统考真题及解析', year: 2022, file: () => import('./2022年计算机统考真题及解析_exam.json') },
  { id: 'exam-math2-2020', name: '2020年考研数学（二）真题', year: 2020, file: () => import('./2020年考研数学（二）真题_exam.json') },
];

export const EXAM_YEARS: number[] = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022];
