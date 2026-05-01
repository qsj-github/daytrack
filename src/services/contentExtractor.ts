/**
 * 内容提取服务
 * 功能：
 * 1. extractArticleContent - 从 URL 提取文章文本内容
 * 2. extractPDFContent - 从 PDF 文件提取文本内容
 */

type PdfTextItem = {
  str: string;
  hasEOL: boolean;
  transform: number[];
};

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

/** 判断字符串是否包含中文 */
function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/** 提取段落时跳过噪音的阈值：无中文且少于 3 个字 */
function isNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length < 3 && !hasChinese(trimmed)) return true;
  return false;
}

/**
 * 从 PDF.js 的 text items 重构为自然段落
 * 利用 hasEOL（换行）和 transform（垂直位置）判断段落边界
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
        const line = currentLines.join(' ').trim();
        if (line) paragraphs.push(line);
        currentLines = [];
      }
      continue;
    }

    // 垂直位置显著变化（超过 2 个单位）→ 新段落
    if (lastY !== null && Math.abs(y - lastY) > 2 && currentLines.length > 0) {
      const line = currentLines.join(' ').trim();
      if (line) paragraphs.push(line);
      currentLines = [];
    }

    currentLines.push(text);
    lastY = y;

    if (item.hasEOL) {
      const line = currentLines.join(' ').trim();
      if (line) paragraphs.push(line);
      currentLines = [];
    }
  }

  // 处理剩余的文本
  if (currentLines.length > 0) {
    const line = currentLines.join(' ').trim();
    if (line) paragraphs.push(line);
  }

  return paragraphs;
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
 * 从 PDF 文件提取文本内容，保留段落结构
 * - 按页提取，添加分页标记
 * - 保留段落结构（非单纯空格拼接）
 * - 过滤页码、页眉页脚等噪音
 *
 * @param file PDF 文件对象
 * @returns 提取的结构化文本
 */
export async function extractPDFContent(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = async () => {
      try {
        const typedArray = new Uint8Array(reader.result as ArrayBuffer);
        const proxyWindow = window as unknown as ProxyWindow;

        if (proxyWindow.pdfjsLib) {
          const pdf = await proxyWindow.pdfjsLib.getDocument(typedArray).promise;
          const allParagraphs: string[] = [];

          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();

            // 用位置信息重构段落，并过滤噪音
            const pageParagraphs = reconstructParagraphs(content.items as PdfTextItem[]);

            if (pageParagraphs.length > 0) {
              allParagraphs.push(`--- 第 ${i} 页 ---`);
              allParagraphs.push(...pageParagraphs);
            }
          }

          resolve(allParagraphs.join('\n\n'));
        } else {
          resolve(`[PDF 文件] ${file.name}\nPDF.js 未加载，无法解析内容。`);
        }
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsArrayBuffer(file);
  });
}
