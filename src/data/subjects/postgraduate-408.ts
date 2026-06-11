import { type KnowledgeEntry, type SubjectConfig } from '../../types';

export const KNOWLEDGE_ENTRIES: KnowledgeEntry[] = [
  {
    id: 'seed-ds',
    subject: 'data-structure',
    subjectName: '数据结构',
    chapter: '教材',
    title: '数据结构（严蔚敏）',
    content: '「数据结构」考研核心教材，作者：严蔚敏，清华大学出版社。覆盖线性表、栈、队列、树、图、查找、排序等核心内容。',
    summary: '考研数据结构经典教材，严蔚敏著，清华大学出版社',
    difficulty: 'intermediate',
    tags: ['数据结构', '教材', '严蔚敏'],
    hasQuestions: false,
    relatedEntries: [],
  },
  {
    id: 'seed-os',
    subject: 'operating-system',
    subjectName: '操作系统',
    chapter: '教材',
    title: '计算机操作系统（汤子瀛）',
    content: '「计算机操作系统」考研核心教材，作者：汤子瀛，西安电子科技大学出版社。覆盖进程管理、内存管理、文件系统、I/O管理等。',
    summary: '考研操作系统经典教材，汤子瀛著，西安电子科技大学出版社',
    difficulty: 'intermediate',
    tags: ['操作系统', '教材', '汤子瀛'],
    hasQuestions: false,
    relatedEntries: [],
  },
  {
    id: 'seed-co',
    subject: 'computer-organization',
    subjectName: '计算机组成原理',
    chapter: '教材',
    title: '计算机组成原理（唐朔飞）',
    content: '「计算机组成原理」考研核心教材，作者：唐朔飞，高等教育出版社。覆盖数据表示、存储系统、指令系统、CPU、总线等。',
    summary: '考研计组经典教材，唐朔飞著，高等教育出版社',
    difficulty: 'intermediate',
    tags: ['计组', '教材', '唐朔飞'],
    hasQuestions: false,
    relatedEntries: [],
  },
  {
    id: 'seed-cn',
    subject: 'computer-network',
    subjectName: '计算机网络',
    chapter: '教材',
    title: '计算机网络（谢希仁）',
    content: '「计算机网络」考研核心教材，作者：谢希仁，电子工业出版社。覆盖物理层、数据链路层、网络层、传输层、应用层、网络安全等。',
    summary: '考研计网经典教材，谢希仁著，电子工业出版社',
    difficulty: 'intermediate',
    tags: ['计网', '教材', '谢希仁'],
    hasQuestions: false,
    relatedEntries: [],
  },
  {
    id: 'seed-circuit',
    subject: 'circuit',
    subjectName: '电路分析',
    chapter: '教材',
    title: '电路（邱关源）',
    content: '「电路」考研核心教材，作者：邱关源，高等教育出版社。覆盖电路基本定律、电阻电路分析、正弦稳态、一阶/二阶电路等。',
    summary: '考研电路经典教材，邱关源著，高等教育出版社',
    difficulty: 'intermediate',
    tags: ['电路', '教材', '邱关源'],
    hasQuestions: false,
    relatedEntries: [],
  },
  {
    id: 'seed-syllabus',
    subject: 'computer-organization',
    subjectName: '计算机组成原理',
    chapter: '考纲',
    title: '408 统考大纲',
    content: '计算机学科专业基础综合（408）全国统考大纲。涵盖数据结构、计算机组成原理、操作系统、计算机网络四门科目。',
    summary: '408 统考大纲，覆盖数据结构、计组、操作系统、计网',
    difficulty: 'beginner',
    tags: ['考纲', '408', '统考'],
    hasQuestions: false,
    relatedEntries: ['seed-ds', 'seed-os', 'seed-co', 'seed-cn'],
  },
];

export const SUBJECTS = [
  { id: 'data-structure', name: '数据结构', icon: '📊', category: '计算机' },
  { id: 'operating-system', name: '操作系统', icon: '💻', category: '计算机' },
  { id: 'computer-organization', name: '计算机组成原理', icon: '🔧', category: '计算机' },
  { id: 'computer-network', name: '计算机网络', icon: '🌐', category: '计算机' },
  { id: 'circuit', name: '电路分析', icon: '⚡', category: '电子' },
] as const;

export const subject408: SubjectConfig = {
  id: 'postgraduate-408',
  name: '408 计算机考研',
  shortName: '408 考研',
  category: '考研',
  icon: '💻',
  gradient: 'from-blue-500 to-cyan-500',
  description: '数据结构·操作系统·计组·计网',
  tags: ['考研', '计算机'],
  textbooks: KNOWLEDGE_ENTRIES,
  knowledgeTree: [],
};

export function getChaptersBySubject(subject: string): string[] {
  const chapters = KNOWLEDGE_ENTRIES
    .filter((e) => e.subject === subject)
    .map((e) => e.chapter);
  return [...new Set(chapters)];
}

export function getEntriesBySubjectAndChapter(
  subject: string,
  chapter: string
): KnowledgeEntry[] {
  return KNOWLEDGE_ENTRIES.filter(
    (e) => e.subject === subject && e.chapter === chapter
  );
}

export async function initializeKnowledgeBase(): Promise<void> {
  const { db } = await import('../../lib/db');
  for (const entry of KNOWLEDGE_ENTRIES) {
    const existing = await db.knowledgeEntries.get(entry.id);
    if (!existing) {
      await db.knowledgeEntries.add(entry);
    }
  }
}
