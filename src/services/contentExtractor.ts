/**
 * 内容提取服务
 * 功能：
 * 1. extractArticleContent - 从 URL 提取文章文本内容
 * 2. extractPDFContent - 从 PDF 文件提取文本内容（向后兼容，返回纯文本）
 * 3. extractPDFContentStructured - 从 PDF 文件提取结构化内容（页码 + 题目边界）
 */

interface PdfTextItem {
  str: string;
  hasEOL: boolean;
  transform: number[];
}

type ProxyWindow = Window & {
  pdfjsLib?: {
    getDocument: (data: Uint8Array) => {
      promise: Promise<{
        numPages: number;
        getPage: (n: number) => Promise<{
          getTextContent: () => Promise<{ items: PdfTextItem[] }>
        }>
      }>
    };
  };
};

/** PDF 结构化输出：按页组织 */
export interface PdfPageContent {
  page: number;
  paragraphs: string[];
}

/** PDF 题目边界 */
export interface QuestionBoundary {
  index: number;
  label: string;
  startPage: number;
  text: string;
}

/** extractPDFContent 返回值 */
export interface StructuredPdfResult {
  pages: PdfPageContent[];
  questions: QuestionBoundary[];
  fullText: string;
}

/** 判断字符串是否包含中文 */
function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/** 判断是否为噪音文本 */
function isNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length < 2 && !hasChinese(trimmed)) return true;
  return false;
}

/** 智能拼接：中文无空格，英文空格分隔 */
function smartJoin(strings: string[]): string {
  if (strings.length === 0) return '';
  if (strings.length === 1) return strings[0] ?? '';

  return strings.reduce((acc, s) => {
    if (!s) return acc;
    if (!acc) return s;
    const lastChar = acc[acc.length - 1];
    const firstChar = s[0];
    const bothAscii = (lastChar ?? '').charCodeAt(0) < 0x2000 && (firstChar ?? '').charCodeAt(0) < 0x2000;
    return acc + (bothAscii ? ' ' : '') + s;
  });
}

/** 表格检测：根据 Y 坐标分行，X 坐标分列 */
function detectTable(items: PdfTextItem[]): { headers: string[]; rows: string[][]; yMin: number; yMax: number } | null {
  if (items.length < 3) return null;

  const textItems = items.filter(item => !isNoise(item.str));
  if (textItems.length < 3) return null;

  // 按 Y 坐标分组（容差 5 单位）
  const yBuckets: PdfTextItem[][] = [];
  const sorted = [...textItems].sort((a, b) => (b.transform?.[5] ?? 0) - (a.transform?.[5] ?? 0));

  const firstItem = sorted[0];
  if (!firstItem) return null;
  let lastY = firstItem.transform?.[5] ?? 0;
  let currentBucket: PdfTextItem[] = [firstItem];

  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i];
    if (!item) continue;
    const y = item.transform?.[5] ?? 0;
    if (Math.abs(y - lastY) <= 5) {
      currentBucket.push(item);
    } else {
      yBuckets.push(currentBucket);
      currentBucket = [item];
      lastY = y;
    }
  }
  yBuckets.push(currentBucket);

  if (yBuckets.length < 2) return null;

  // 检查行数是否一致（表格特征）
  const rowSizes = yBuckets.map(r => r.length);
  const maxCols = Math.max(...rowSizes);
  const minCols = Math.min(...rowSizes);

  if (maxCols < 2) return null;
  if (maxCols - minCols > 1 && maxCols > 3) return null;

  // 提取单元格文本，按 X 坐标排序
  const rows = yBuckets.map(row => {
    return row
      .sort((a, b) => (a.transform?.[4] ?? 0) - (b.transform?.[4] ?? 0))
      .map(item => item.str.trim());
  });

  return {
    headers: rows[0] || [],
    rows: rows.slice(1),
    // 表格实际 Y 范围（用于在 extractPageContent 中区分表格外文本）
    yMin: Math.min(...yBuckets.flat().map(item => item.transform?.[5] ?? 0)),
    yMax: Math.max(...yBuckets.flat().map(item => item.transform?.[5] ?? 0)),
  };
}

/** 检测题目边界 */
function detectQuestionBoundaries(pages: PdfPageContent[]): QuestionBoundary[] {
  const questions: QuestionBoundary[] = [];
  let globalIndex = 0;

  // 匹配常见题号格式：1. 1、(1) 一、 第1题
  const qPattern = /^\s*(\d{1,3})[.、）)]\s*|^\s*第\s*(\d{1,3})\s*题|^\s*([一二三四五六七八九十]+)[、.]\s*/;

  for (const page of pages) {
    for (const para of page.paragraphs) {
      const match = para.match(qPattern);
      if (match) {
        const label = (match[1] || match[2] || match[3] || '').trim();
        questions.push({
          index: globalIndex++,
          label,
          startPage: page.page,
          text: para,
        });
      }
    }
  }

  return questions;
}

/**
 * 从 PDF.js 的 text items 重构为自然段落
 * 改进：中文智能拼接，更宽松的噪音过滤
 */
function reconstructParagraphs(items: PdfTextItem[]): string[] {
  const paragraphs: string[] = [];
  let currentLines: string[] = [];
  let lastY: number | null = null;

  for (const item of items) {
    const text = item.str;
    const y = item.transform?.[5] ?? 0;

    if (isNoise(text)) {
      if (item.hasEOL && currentLines.length > 0) {
        const line = smartJoin(currentLines);
        if (line) paragraphs.push(line);
        currentLines = [];
      }
      continue;
    }

    // 垂直位置显著变化（超过 2 个单位）→ 新段落
    if (lastY !== null && Math.abs(y - lastY) > 2 && currentLines.length > 0) {
      const line = smartJoin(currentLines);
      if (line) paragraphs.push(line);
      currentLines = [];
    }

    currentLines.push(text);
    lastY = y;

    if (item.hasEOL) {
      const line = smartJoin(currentLines);
      if (line) paragraphs.push(line);
      currentLines = [];
    }
  }

  if (currentLines.length > 0) {
    const line = smartJoin(currentLines);
    if (line) paragraphs.push(line);
  }

  return paragraphs;
}

/**
 * 从一页 PDF items 中提取段落 + 表格
 */
function extractPageContent(items: PdfTextItem[]): string[] {
  const result: string[] = [];

  // 尝试表格检测
  const table = detectTable(items);
  if (table && table.headers.length >= 2 && table.rows.length >= 1) {
    // 表格前后可能有文本，分段处理（按表格实际 Y 范围划分，而非整页）
    const textItems = items.filter(item => !isNoise(item.str));
    const tableYMin = table.yMin;
    const tableYMax = table.yMax;

    const beforeText: PdfTextItem[] = [];
    const afterText: PdfTextItem[] = [];
    const inTable: PdfTextItem[] = [];

    for (const item of textItems) {
      const y = item.transform?.[5] ?? 0;
      if (y > tableYMax + 5) beforeText.push(item);
      else if (y < tableYMin - 5) afterText.push(item);
      else inTable.push(item);
    }

    // 添加表格前的文本
    if (beforeText.length > 0) {
      const beforeParagraphs = reconstructParagraphs(beforeText);
      result.push(...beforeParagraphs);
    }

    // 添加表格
    const headerLine = table.headers.join(' | ');
    const separatorLine = table.headers.map(() => '---').join(' | ');
    const dataLines = table.rows.map(row => row.join(' | '));
    result.push(`[表格]\n${headerLine}\n${separatorLine}\n${dataLines.join('\n')}`);

    // 添加表格后的文本
    if (afterText.length > 0) {
      const afterParagraphs = reconstructParagraphs(afterText);
      result.push(...afterParagraphs);
    }
  } else {
    // 无表格，普通段落提取
    result.push(...reconstructParagraphs(items));
  }

  return result;
}

/**
 * 从 URL 提取文章内容
 * @param url 文章 URL
 * @param proxyUrl 可选的 CORS 代理地址
 * @returns 提取的文章纯文本
 */
export async function extractArticleContent(url: string, proxyUrl?: string): Promise<string> {
  if (proxyUrl) {
    const response = await fetch(`${proxyUrl}/${encodeURIComponent(url)}`);
    if (!response.ok) throw new Error(`代理请求失败: ${response.status}`);
    return await response.text();
  }

  const response = await fetch(url, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; DayTrack/1.0)',
    },
  });

  if (!response.ok) throw new Error(`获取页面失败: ${response.status}`);

  const html = await response.text();
  return extractTextFromHTML(html);
}

/**
 * 从 HTML 文本中提取主要内容
 */
function extractTextFromHTML(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const scripts = doc.querySelectorAll('script, style, nav, header, footer, aside');
  scripts.forEach(el => el.remove());

  const article = doc.querySelector('article') ||
    doc.querySelector('main') ||
    doc.querySelector('[role="main"]') ||
    doc.querySelector('.content') ||
    doc.querySelector('.post') ||
    doc.body;

  if (!article) return doc.body?.textContent?.trim() || '';

  const elements = article.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, code');
  const texts: string[] = [];

  elements.forEach(el => {
    const text = el.textContent?.trim();
    if (text && text.length > 10) {
      texts.push(text);
    }
  });

  return texts.join('\n\n');
}

/**
 * 从 PDF 文件提取结构化内容（带页码映射和题目边界识别）
 *
 * @param file PDF 文件对象
 * @returns 结构化提取结果：按页组织的段落 + 识别出的题目边界
 */
export async function extractPDFContentStructured(file: File): Promise<StructuredPdfResult> {
  const pages: PdfPageContent[] = [];

  const typedArray = await file.arrayBuffer().then(buf => new Uint8Array(buf));
  const proxyWindow = window as unknown as ProxyWindow;

  if (!proxyWindow.pdfjsLib) {
    return {
      pages: [{ page: 1, paragraphs: [`[PDF 文件] ${file.name} — PDF.js 未加载`] }],
      questions: [],
      fullText: `[PDF 文件] ${file.name}\nPDF.js 未加载，无法解析内容。`,
    };
  }

  const pdf = await proxyWindow.pdfjsLib.getDocument(typedArray).promise;

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageParagraphs = extractPageContent(content.items as PdfTextItem[]);

    if (pageParagraphs.length > 0) {
      pages.push({ page: i, paragraphs: pageParagraphs });
    }
  }

  const questions = detectQuestionBoundaries(pages);

  const fullText = pages
    .map(p => `--- 第 ${p.page} 页 ---\n${p.paragraphs.join('\n\n')}`)
    .join('\n\n');

  return { pages, questions, fullText };
}

/**
 * 从 PDF 文件提取纯文本（向后兼容）
 * 内部调用 extractPDFContentStructured，返回拼接后的字符串
 */
export async function extractPDFContent(file: File): Promise<string> {
  const result = await extractPDFContentStructured(file);
  return result.fullText;
}
