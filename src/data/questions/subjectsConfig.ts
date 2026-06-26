export interface SubjectEntry {
  id: string;
  name: string;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
}

export const TEXTBOOK_SUBJECTS: SubjectEntry[] = [
  { id: 'wangdao-structures',     name: '王道·数据结构',           file: () => import('./2026王道数据结构_exam.json') },
  { id: 'wangdao-organization',   name: '王道·计算机组成原理',     file: () => import('./2026王道计算机组成原理_exam.json') },
  { id: 'wangdao-network',        name: '王道·计算机网络',         file: () => import('./2026王道计算机网络_exam.json') },
  { id: 'wangdao-os',             name: '王道·操作系统',           file: () => import('./2026王道操作系统_exam.json') },
];

export interface ExamEntry {
  id: string;
  name: string;
  year: number;
  category: string;
  file: () => Promise<{ default: Record<string, unknown>[] }>;
  timeLimit?: number;
}

export interface ExamCategory {
  id: string;
  label: string;
  icon: string;
}

export const EXAM_CATEGORIES: ExamCategory[] = [
  { id: '408', label: '408计算机统考', icon: '💻' },
  { id: 'math', label: '考研数学', icon: '📐' },
  { id: 'english', label: '考研英语', icon: '📖' },
];

export const EXAM_SUBJECTS: ExamEntry[] = [
  { id: 'exam-408-2009', name: '2009年计算机统考真题及解析', year: 2009, category: '408', file: () => import('./2009年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2010', name: '2010年计算机统考真题及解析', year: 2010, category: '408', file: () => import('./2010年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2011', name: '2011年计算机统考真题及解析', year: 2011, category: '408', file: () => import('./2011年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2012', name: '2012年计算机统考真题及解析', year: 2012, category: '408', file: () => import('./2012年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2013', name: '2013年计算机统考真题及解析', year: 2013, category: '408', file: () => import('./2013年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2014', name: '2014年计算机统考真题及解析', year: 2014, category: '408', file: () => import('./2014年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2015', name: '2015年计算机统考真题及解析', year: 2015, category: '408', file: () => import('./2015年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2016', name: '2016年计算机统考真题及解析', year: 2016, category: '408', file: () => import('./2016年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2017', name: '2017年计算机统考真题及解析', year: 2017, category: '408', file: () => import('./2017年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2018', name: '2018年计算机统考真题及解析', year: 2018, category: '408', file: () => import('./2018年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2019', name: '2019年计算机统考真题及解析', year: 2019, category: '408', file: () => import('./2019年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2020', name: '2020年计算机统考真题及解析', year: 2020, category: '408', file: () => import('./2020年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2021', name: '2021年计算机统考真题及解析', year: 2021, category: '408', file: () => import('./2021年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2022', name: '2022年计算机统考真题及解析', year: 2022, category: '408', file: () => import('./2022年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2023', name: '2023年计算机统考真题及解析', year: 2023, category: '408', file: () => import('./2023年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2024', name: '2024年计算机统考真题及解析', year: 2024, category: '408', file: () => import('./2024年计算机统考真题及解析_exam.json') },
  { id: 'exam-408-2025', name: '2025年计算机统考真题及解析', year: 2025, category: '408', file: () => import('./2025年计算机统考真题及解析_exam.json') },
  { id: 'exam-math2-2015', name: '2015年考研数学（二）真题', year: 2015, category: 'math', file: () => import('./2015年考研数学（二）真题_exam.json') },
  { id: 'exam-math2-2016', name: '2016年考研数学（二）真题', year: 2016, category: 'math', file: () => import('./2016年考研数学（二）真题_exam.json') },
  { id: 'exam-math2-2017', name: '2017年考研数学（二）真题', year: 2017, category: 'math', file: () => import('./2017年考研数学（二）真题_exam.json') },
  { id: 'exam-math2-2018', name: '2018年考研数学（二）真题', year: 2018, category: 'math', file: () => import('./2018年考研数学（二）真题_exam.json') },
  { id: 'exam-math2-2019', name: '2019年考研数学（二）真题', year: 2019, category: 'math', file: () => import('./2019年考研数学（二）真题_exam.json') },
  { id: 'exam-math2-2020', name: '2020年考研数学（二）真题', year: 2020, category: 'math', file: () => import('./2020年考研数学（二）真题_exam.json') },
  { id: 'exam-英语二-2014', name: '2014年英语二真题', year: 2014, category: 'english', file: () => import('./2014年英语二真题_exam.json') },
  { id: 'exam-英语二-2015', name: '2015年英语二真题', year: 2015, category: 'english', file: () => import('./2015年英语二真题_exam.json') },
  { id: 'exam-英语二-2016', name: '2016年英语二真题', year: 2016, category: 'english', file: () => import('./2016年英语二真题_exam.json') },
  { id: 'exam-英语二-2017', name: '2017年英语二真题', year: 2017, category: 'english', file: () => import('./2017年英语二真题_exam.json') },
  { id: 'exam-英语二-2018', name: '2018年英语二真题', year: 2018, category: 'english', file: () => import('./2018年英语二真题_exam.json') },
  { id: 'exam-英语二-2019', name: '2019年英语二真题', year: 2019, category: 'english', file: () => import('./2019年英语二真题_exam.json') },
  { id: 'exam-英语二-2020', name: '2020年英语二真题', year: 2020, category: 'english', file: () => import('./2020年英语二真题_exam.json') },
  { id: 'exam-英语二-2021', name: '2021年英语二真题', year: 2021, category: 'english', file: () => import('./2021年英语二真题_exam.json') },
  { id: 'exam-英语二-2022', name: '2022年英语二真题', year: 2022, category: 'english', file: () => import('./2022年英语二真题_exam.json') },
  { id: 'exam-英语二-2023', name: '2023年英语二真题', year: 2023, category: 'english', file: () => import('./2023年英语二真题_exam.json') },
  { id: 'exam-英语二-2024', name: '2024年英语二真题', year: 2024, category: 'english', file: () => import('./2024年英语二真题_exam.json') },
];

export const EXAM_YEARS: number[] = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
