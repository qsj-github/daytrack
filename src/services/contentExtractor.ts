/**
 * 内容提取服务
 * 功能：
 * 1. extractArticleContent - 从 URL 提取文章文本内容
 * 2. extractPDFContent - 从 PDF 文件提取文本内容
 */

// 代理服务器类型声明
type ProxyWindow = Window & {
  pdfjsLib?: {
    getDocument: (data: Uint8Array) => {
      promise: Promise<{
        numPages: number;
        getPage: (n: number) => Promise<{
          getTextContent: () => Promise<{ items: { str: string }[] }>
        }>
      }>
    };
  };
};

/**
 * 从 URL 提取文章内容
 * @param url 文章 URL
 * @param proxyUrl 可选的 CORS 代理地址
 * @returns 提取的文章纯文本
 */
export async function extractArticleContent(url: string, proxyUrl?: string): Promise<string> {
  // 如果提供了代理地址，通过代理请求（解决跨域问题）
  if (proxyUrl) {
    const response = await fetch(`${proxyUrl}/${encodeURIComponent(url)}`);
    if (!response.ok) throw new Error(`代理请求失败: ${response.status}`);
    return await response.text();
  }

  // 直接请求（可能遇到跨域限制）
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
 * 策略：移除脚本、样式、导航等无关内容，选择 article/main 等主要容器
 * @param html HTML 文本
 * @returns 提取的纯文本
 */
function extractTextFromHTML(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // 移除无关元素
  const scripts = doc.querySelectorAll('script, style, nav, header, footer, aside');
  scripts.forEach(el => el.remove());

  // 尝试找到主要内容容器
  const article = doc.querySelector('article') ||
    doc.querySelector('main') ||
    doc.querySelector('[role="main"]') ||
    doc.querySelector('.content') ||
    doc.querySelector('.post') ||
    doc.body;

  if (!article) return doc.body?.textContent?.trim() || '';

  // 提取段落和标题文本
  const elements = article.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, code');
  const texts: string[] = [];

  elements.forEach(el => {
    const text = el.textContent?.trim();
    // 过滤掉太短的文本（通常是噪音）
    if (text && text.length > 10) {
      texts.push(text);
    }
  });

  return texts.join('\n\n');
}

/**
 * 从 PDF 文件提取文本内容
 * 使用 PDF.js 库解析 PDF
 * @param file PDF 文件对象
 * @returns 提取的文本内容
 */
export async function extractPDFContent(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = async () => {
      try {
        const typedArray = new Uint8Array(reader.result as ArrayBuffer);
        const proxyWindow = window as unknown as ProxyWindow;

        // 检查是否已加载 PDF.js
        if (proxyWindow.pdfjsLib) {
          const pdf = await proxyWindow.pdfjsLib.getDocument(typedArray).promise;
          const texts: string[] = [];

          // 逐页提取文本
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            const pageText = content.items.map(item => item.str).join(' ');
            texts.push(pageText);
          }

          resolve(texts.join('\n\n'));
        } else {
          // PDF.js 未加载，返回提示信息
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
