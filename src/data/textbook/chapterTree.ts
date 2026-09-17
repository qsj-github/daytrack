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
  pdfFiles: { file: string; startPage: number; endPage: number }[];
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
  sectionNodes: ChapterNode[];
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
    const chapterNum = parts.length > 0 ? parseInt(parts[0] ?? '', 10) || 0 : 0;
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

/**
 * 按section去重，每个X.Y小节保留第一个节点作为导航代表。
 * 用于目录渲染和上/下一节导航，避免同一节重复显示。
 */
function buildSectionNodes(chapters: ChapterNode[]): ChapterNode[] {
  const seen = new Set<string>();
  return chapters.filter(node => {
    if (!node.section || seen.has(node.section)) return false;
    seen.add(node.section);
    return true;
  });
}

/** 按主章号分组的章节 */
function buildChaptersByNumber(chapters: ChapterNode[]): Map<number, ChapterNode[]> {
  const map = new Map<number, ChapterNode[]>();
  for (const node of chapters) {
    const list = map.get(node.chapterNum);
    if (list) {
      list.push(node);
    } else {
      map.set(node.chapterNum, [node]);
    }
  }
  return map;
}

// 四科章节标题表（兜底用，优先使用 pageMap.chapterPageMap 中的 title）
const DS_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 绪论', 2: '第2章 线性表', 3: '第3章 栈、队列和数组', 4: '第4章 串',
  5: '第5章 树与二叉树', 6: '第6章 图', 7: '第7章 查找', 8: '第8章 排序',
};
const OS_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机系统概述', 2: '第2章 进程与线程', 3: '第3章 内存管理',
  4: '第4章 文件管理', 5: '第5章 输入/输出（I/O）管理',
};
const CO_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机系统概述', 2: '第2章 数据的表示和运算', 3: '第3章 存储器层次结构',
  4: '第4章 指令系统', 5: '第5章 中央处理器（CPU）', 6: '第6章 总线', 7: '第7章 输入/输出系统',
};
const NETWORK_CHAPTER_TITLES: Record<number, string> = {
  1: '第1章 计算机网络体系结构', 2: '第2章 物理层', 3: '第3章 数据链路层',
  4: '第4章 网络层', 5: '第5章 传输层', 6: '第6章 应用层',
};

// 构建 4 科配置（每科 buildChapterTree 只调用一次，结果复用给 chapters 和 chaptersByNumber）
const dsChapters = buildChapterTree(dsKnowledgeTags);
const osChapters = buildChapterTree(osKnowledgeTags);
const coChapters = buildChapterTree(coKnowledgeTags);
const networkChapters = buildChapterTree(networkKnowledgeTags);

const dsSectionNodes = buildSectionNodes(dsChapters);
const osSectionNodes = buildSectionNodes(osChapters);
const coSectionNodes = buildSectionNodes(coChapters);
const networkSectionNodes = buildSectionNodes(networkChapters);

// 数据结构科目配置：作为未知科目的回退默认值
const DS_SUBJECT_CONFIG: SubjectConfig = {
  chapters: dsChapters,
  sectionNodes: dsSectionNodes,
  pageMap: dsPdfPageMap as PdfPageMap,
  chapterTitles: DS_CHAPTER_TITLES,
  chaptersByNumber: buildChaptersByNumber(dsSectionNodes),
};

const SUBJECT_CONFIGS: Record<string, SubjectConfig> = {
  'wangdao-structures': DS_SUBJECT_CONFIG,
  'wangdao-os': {
    chapters: osChapters,
    sectionNodes: osSectionNodes,
    pageMap: osPdfPageMap as PdfPageMap,
    chapterTitles: OS_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(osSectionNodes),
  },
  'wangdao-organization': {
    chapters: coChapters,
    sectionNodes: coSectionNodes,
    pageMap: coPdfPageMap as PdfPageMap,
    chapterTitles: CO_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(coSectionNodes),
  },
  'wangdao-network': {
    chapters: networkChapters,
    sectionNodes: networkSectionNodes,
    pageMap: networkPdfPageMap as PdfPageMap,
    chapterTitles: NETWORK_CHAPTER_TITLES,
    chaptersByNumber: buildChaptersByNumber(networkSectionNodes),
  },
};

/** 获取科目配置（未知科目回退到数据结构） */
function getSubjectConfig(subject: string): SubjectConfig {
  return SUBJECT_CONFIGS[subject] || DS_SUBJECT_CONFIG;
}

/** 获取科目的章节列表（含所有知识点标签） */
export function getChapters(subject: string): ChapterNode[] {
  return getSubjectConfig(subject).chapters;
}

/** 获取科目的去重小节列表（每个X.Y一个节点，用于导航和目录） */
export function getSectionNodes(subject: string): ChapterNode[] {
  return getSubjectConfig(subject).sectionNodes;
}

/** 获取科目按主章号分组的去重小节 */
export function getChaptersByNumber(subject: string): Map<number, ChapterNode[]> {
  return getSubjectConfig(subject).chaptersByNumber;
}

/** 获取章节标题（优先使用 pageMap 中的 title，兜底使用硬编码标题表） */
export function getChapterTitle(subject: string, chapterNum: number): string {
  const config = getSubjectConfig(subject);
  const pageMapEntry = config.pageMap.chapterPageMap[String(chapterNum)];
  if (pageMapEntry?.title) {
    return `第${chapterNum}章 ${pageMapEntry.title}`;
  }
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

/** 根据 subject 返回 PDF 文件 URL。
 *  - dev：默认 /data/textbooks/xxx.pdf（public 目录静态服务）
 *  - 生产：通过 VITE_PDF_BASE_URL 指向服务器独立静态路径，PDF 不打包进 dist
 */
export function getPdfUrl(subject: string, pdfIndex = 0): string {
  const config = getSubjectConfig(subject);
  const file = config.pageMap.pdfFiles[pdfIndex] ?? config.pageMap.pdfFiles[0];
  const filename = file ? file.file : '数据结构.pdf';
  const baseUrl = import.meta.env.VITE_PDF_BASE_URL || '/data/textbooks';
  const normalizedBase = baseUrl.replace(/\/$/, '');
  return `${normalizedBase}/${filename}`;
}

/** 科目对应的教材 PDF 文件名（用于缺失提示） */
export function getPdfFileName(subject: string): string {
  const config = getSubjectConfig(subject);
  return config.pageMap.pdfFiles[0]?.file ?? '数据结构.pdf';
}

/** 小节在 PDF 中的页码范围（用于阅读进度估算） */
export interface SectionPageRange {
  pdfIndex: number;
  startPage: number;
  /** 下一小节起始页 - 1；末小节取所在 PDF 文件末页 */
  endPage: number;
}

/**
 * 计算小节阅读进度（0~1），供章节完成判定使用。
 *
 * 区间塌缩为单页时（相邻小节共用起始页，如组成原理 7.1/7.2 同为 301 页）
 * 该页即本节全部内容，停留该页即视为读完——否则 span 为 0 会让进度恒为
 * 0，该小节永远无法标记完成。
 */
export function computeSectionScrollProgress(range: SectionPageRange, page: number): number {
  const span = range.endPage - range.startPage;
  if (span <= 0) return 1;
  return Math.min(Math.max((page - range.startPage) / span, 0), 1);
}

/**
 * 计算小节的页码范围：以去重小节列表中下一个有页码映射的小节起始页为界。
 * 无任何页码映射时返回 undefined。
 */
export function getSectionPageRange(subject: string, nodeId: string): SectionPageRange | undefined {
  const config = getSubjectConfig(subject);
  const node = config.chapters.find(c => c.id === nodeId);
  if (!node) return undefined;

  const current = getNodePdfLocation(subject, nodeId);
  if (!current) return undefined;

  const sectionNodes = config.sectionNodes;
  const idx = sectionNodes.findIndex(n => n.section === node.section);
  if (idx < 0) return { pdfIndex: current.pdfIndex, startPage: current.page, endPage: current.page };

  for (let i = idx + 1; i < sectionNodes.length; i++) {
    const nextNode = sectionNodes[i];
    if (!nextNode) continue;
    const nextLoc = getNodePdfLocation(subject, nextNode.id);
    // 跨 PDF 文件时以上一小节所在文件的末页兜底
    if (nextLoc && nextLoc.pdfIndex === current.pdfIndex) {
      return { pdfIndex: current.pdfIndex, startPage: current.page, endPage: Math.max(nextLoc.page - 1, current.page) };
    }
  }

  const pdfFile = config.pageMap.pdfFiles[current.pdfIndex];
  return { pdfIndex: current.pdfIndex, startPage: current.page, endPage: pdfFile?.endPage ?? current.page };
}
