/**
 * 考研教材种子元信息
 *
 * 设计说明：
 * 此文件只存放教材的元信息（书名、章节），不包含具体知识内容。
 * 用户选择教材后点击导入，系统会：
 *   1. 引导用户上传自己的 PDF 文件
 *   2. 自动触发 AI 提取摘要（复用 AiSummaryPanel）
 *   3. 自动触发 RAG 向量嵌入（复用 rag.ts embedDocument）
 *   4. 可通过 AI 对话面板提问教材内容
 *
 * 这样做的好处：
 *   - PDF 文件不入 Git，避免仓库过大
 *   - 用户可以上传自己购买的合法教材
 *   - 知识点由 AI 实时抽取，比硬编码更灵活准确
 */

import { type KnowledgeEntry } from '../types';

/**
 * 预置教材种子列表
 * 每个种子仅含科目分类和占位 ID，真实内容由用户导入 PDF 后生成
 */
export const KNOWLEDGE_ENTRIES: KnowledgeEntry[] = [
  // ==================== 计算机考研经典教材 ====================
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

/**
 * 科目元信息
 */
export const SUBJECTS = [
  { id: 'data-structure', name: '数据结构', icon: '📊', category: '计算机' },
  { id: 'operating-system', name: '操作系统', icon: '💻', category: '计算机' },
  { id: 'computer-organization', name: '计算机组成原理', icon: '🔧', category: '计算机' },
  { id: 'computer-network', name: '计算机网络', icon: '🌐', category: '计算机' },
  { id: 'circuit', name: '电路分析', icon: '⚡', category: '电子' },
] as const;

/** 获取某个科目的所有章节 */
export function getChaptersBySubject(subject: string): string[] {
  const chapters = KNOWLEDGE_ENTRIES
    .filter((e) => e.subject === subject)
    .map((e) => e.chapter);
  return [...new Set(chapters)];
}

/** 按科目+章节获取条目 */
export function getEntriesBySubjectAndChapter(
  subject: string,
  chapter: string
): KnowledgeEntry[] {
  return KNOWLEDGE_ENTRIES.filter(
    (e) => e.subject === subject && e.chapter === chapter
  );
}

/**
 * 初始化知识库种子到 Dexie
 * 幂等操作：已存在的种子不会重复插入
 */
export async function initializeKnowledgeBase(): Promise<void> {
  const { db } = await import('../lib/db');

  for (const entry of KNOWLEDGE_ENTRIES) {
    const existing = await db.knowledgeEntries.get(entry.id);
    if (!existing) {
      await db.knowledgeEntries.add(entry);
    }
  }
}
