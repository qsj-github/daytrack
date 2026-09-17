/**
 * PDF 阅读器（pdfjs-viewer）URL / hash 构造纯函数。
 * 与 iframe/浏览器解耦，便于单元测试（含中文文件名 URL 编码）。
 */

/** 生成 viewer 跳页 hash（进入 PDF 时定位到目标页 + 整页适配） */
export function buildPdfViewerHash(page: number): string {
  return `#page=${page}&zoom=page-fit&pagemode=none`;
}

/** 拼接 pdfjs-viewer 完整 URL：file 参数 URL 编码后附带初始 hash */
export function buildPdfViewerSrc(fileUrl: string, page = 1): string {
  const encoded = encodeURIComponent(fileUrl);
  return `/pdfjs-viewer/web/viewer.html?file=${encoded}${buildPdfViewerHash(page)}`;
}