import dsKnowledgeTags from '@/data/questions/ds_knowledge_tags.json';
import osKnowledgeTags from '@/data/questions/os_knowledge_tags.json';
import coKnowledgeTags from '@/data/questions/co_knowledge_tags.json';
import networkKnowledgeTags from '@/data/questions/network_knowledge_tags.json';
import dsPdfPageMap from '@/data/textbook/ds_pdf_page_map.json';
import osPdfPageMap from '@/data/textbook/os_pdf_page_map.json';
import coPdfPageMap from '@/data/textbook/co_pdf_page_map.json';
import networkPdfPageMap from '@/data/textbook/network_pdf_page_map.json';
import type { ChapterNode } from '@/types';

/** PDF 文件位置（pdfIndex → URL） */
interface PdfLocation {
  pdfIndex: number;
  page: number;
}

/** 章节页码映射 JSON 结构 */
interface PdfPageMap {
  pdfFiles: Array<{ file: string; startPage: number; endPage: number }>;
  chapterPageMap: Record<string, { pdfIndex: number; page: number; title: string; estimated?: boolean }>;
  sectionPageMap: Record<string, { pdfIndex: number; page: number; title: string; estimated?: boolean }>;
}

interface KnowledgeTagEntry {
  id: string;
  label?: string;
  section?: string;
  sectionName?: string;
  keywords?: string[];
}

/** 科目配置：subjectId → knowledge_tags + page_map + 章节标题表 */
interface SubjectConfig {
  chapters: ChapterNode[];
  pageMap: PdfPageMap;
  chapterTitles: Record<number, string>;
  chaptersByNumber: Map<number, ChapterNode[]>;
}

/**
 * 从 knowledge_tags.json 构建章节树。
 * knowledge_tags.json 是扁平结构，通过 section 数字解析为层级。
 */
function buildChapterTree(tags: Record<string, KnowledgeTagEntry>): ChapterNode[] {
  return Object.values(tags).map((tag) => {
    const section: string = tag.section || '';
    const parts = section.split('.');
    const chapterNum = parts.length > 0 ? parseInt(parts[0], 10) || 0 : 0;
    return {
      id: tag.id,
      label: tag.label || tag.sectionName || section,
      section,
      sectionName: tag.sectionName || '',
      keywords: tag.keywords || [],
      level: parts.length > 1 ? 1 : 0,
      chapterNum,
    };
  }).sort((a, b) => {
    const aParts = a.section.split('.').map(n => parseInt(n, 10) || 0);
    const bParts = b.section.split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
      const aVal = aParts[i] || 0;
      const bVal = bParts[i] || 0;
      if (aVal !== bVal) return aVal - bVal;
    }
    return 0;
  });
}

/** 按主章号分组的章节 */
function buildChaptersByNumber(chapters: ChapterNode[]): Map<number, ChapterNode[]> {
  const map = new Map<number, ChapterNode[]>();
  for (const node of chapters) {
    if (!map.has(node.chapterNum)) map.set(node.chapterNum, []);
    map.get(node.chapterNum)!.push(node);
  }
  return map;
}

// 四科章节标题表
const DS_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 绪论', 2: '第2章 线性表', 3: '第3章 栈、队列和数组', 4: '第4章 串',
  5: '第5章 树与二叉树', 6: '第6章 图', 7: '第7章 查找', 8: '第8章 排序',
};
const OS_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机系统概述', 2: '第2章 进程与线程', 3: '第3章 内存管理',
  4: '第4章 文件管理', 5: '第5章 输入输出（I/O）管理',
};
const CO_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机系统概述', 2: '第2章 数据的表示和运算', 3: '第3章 存储器层次结构',
  4: '第4章 指令系统', 5: '第5章 中央处理器（CPU）', 6: '第6章 总线', 7: '第7章 输入输出系统',
};
const NETWORK_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机网络体系结构', 2: '第2章 物理层', 3: '第3章 数据链路层',
  4: '第4章 网络层', 5: '第5章 传输层', 6: '第6章 应用层',
};

// 构建 4 科配置
const SUBJECT_CONFIGS: Record<string, SubjectConfig> = {
  'wangdao-structures': {
    chapters: buildChapterTree(dsKnowledgeTags),
    pageMap: dsPdfPageMap as PdfPageMap,
    chapterTitles: DS_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(buildChapterTree(dsKnowledgeTags)),
  },
  'wangdao-os': {
    chapters: buildChapterTree(osKnowledgeTags),
    pageMap: osPdfPageMap as PdfPageMap,
    chapterTitles: OS_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(buildChapterTree(osKnowledgeTags)),
  },
  'wangdao-organization': {
    chapters: buildChapterTree(coKnowledgeTags),
    pageMap: coPdfPageMap as PdfPageMap,
    chapterTitles: CO_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(buildChapterTree(coKnowledgeTags)),
  },
  'wangdao-network': {
    chapters: buildChapterTree(networkKnowledgeTags),
    pageMap: networkPdfPageMap as PdfPageMap,
    chapterTitles: NETWORK_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(buildChapterTree(networkKnowledgeTags)),
  },
};

/** 获取科目配置（未知科目回退到数据结构） */
function getSubjectConfig(subject: string): SubjectConfig {
  return SUBJECT_CONFIGS[subject] || SUBJECT_CONFIGS['wangdao-structures'];
}

/** 获取科目的章节列表 */
export function getChapters(subject: string): ChapterNode[] {
  return getSubjectConfig(subject).chapters;
}

/** 获取科目按主章号分组的章节 */
export function getChaptersByNumber(subject: string): Map<number, ChapterNode[]> {
  return getSubjectConfig(subject).chaptersByNumber;
}

/** 获取章节标题 */
export function getChapterTitle(subject: string, chapterNum: number): string {
  const config = getSubjectConfig(subject);
  return config.chapterTitles[chapterNum] || `第${chapterNum}章`;
}

/** 根据 nodeId 查找章节节点 */
export function findChapterById(subject: string, nodeId: string): ChapterNode | undefined {
  return getSubjectConfig(subject).chapters.find(c => c.id === nodeId);
}

/** 根据 nodeId 返回对应的 PDF 位置 */
export function getNodePdfLocation(subject: string, nodeId: string): PdfLocation | undefined {
  const config = getSubjectConfig(subject);
  const node = config.chapters.find(c => c.id === nodeId);
  if (!node) return undefined;

  const sectionEntry = config.pageMap.sectionPageMap[node.section];
  if (sectionEntry) {
    return { pdfIndex: sectionEntry.pdfIndex, page: sectionEntry.page };
  }

  const chapterEntry = config.pageMap.chapterPageMap[String(node.chapterNum)];
  if (chapterEntry) {
    return { pdfIndex: chapterEntry.pdfIndex, page: chapterEntry.page };
  }

  return undefined;
}

/** 根据 subject 返回 PDF 文件 URL */
export function getPdfUrl(subject: string): string {
  const config = getSubjectConfig(subject);
  const file = config.pageMap.pdfFiles[0];
  return file ? `/data/textbooks/${file.file}` : '/data/textbooks/数据结构.pdf';
}

// ========== 向后兼容导出（数据结构） ==========
// 保留这些导出避免破坏现有引用，新代码应使用上面的 subject 参数化函数

/** @deprecated 使用 getChapters('wangdao-structures') 代替 */
export const DATA_STRUCTURES_CHAPTERS: ChapterNode[] = SUBJECT_CONFIGS['wangdao-structures'].chapters;

/** @deprecated 使用 getChaptersByNumber('wangdao-structures') 代替 */
export const CHAPTERS_BY_NUMBER: Map<number, ChapterNode[]> = SUBJECT_CONFIGS['wangdao-structures'].chaptersByNumber;

/** @deprecated 使用 getChapterTitle('wangdao-structures', chNum) 代替 */
export function getChapterTitleLegacy(chapterNum: number): string {
  return DS_CHAPTER_TITLES[chapterNum] || `第${chapterNum}章`;
}

/** @deprecated 使用 findChapterById('wangdao-structures', nodeId) 代替 */
export function findChapterByIdLegacy(nodeId: string): ChapterNode | undefined {
  return SUBJECT_CONFIGS['wangdao-structures'].chapters.find(c => c.id === nodeId);
}

/** @deprecated 使用 getPdfUrl('wangdao-structures') 代替 */
export function getPdfUrlByIndex(_pdfIndex: number, subject?: string): string {
  return getPdfUrl(subject || 'wangdao-structures');
}
