import { describe, it, expect } from 'vitest';
import { buildPdfViewerHash, buildPdfViewerSrc } from '../pdf';

describe('buildPdfViewerHash', () => {
  it('生成 page 定位 hash（page-fit 整页适配）', () => {
    expect(buildPdfViewerHash(12)).toBe('#page=12&zoom=page-fit&pagemode=none');
  });
});

describe('buildPdfViewerSrc', () => {
  it('拼接 viewer URL 且 file 参数 URL 编码', () => {
    expect(buildPdfViewerSrc('/data/textbooks/数据结构.pdf')).toBe(
      '/pdfjs-viewer/web/viewer.html?file=%2Fdata%2Ftextbooks%2F%E6%95%B0%E6%8D%AE%E7%BB%93%E6%9E%84.pdf#page=1&zoom=page-fit&pagemode=none',
    );
  });

  it('透传 page 参数生成初始 hash', () => {
    const src = buildPdfViewerSrc('/data/textbooks/操作系统.pdf', 42);
    expect(src).toContain('file=');
    expect(src).toContain('#page=42&zoom=page-fit&pagemode=none');
  });

  it('顶层 URL 不含未编码的 &', () => {
    const src = buildPdfViewerSrc('/a b/c.pdf', 1);
    // 空格必须被编码，且 viewer 路径与 file 参数间用 ? 分隔
    expect(src).toMatch(/^\/pdfjs-viewer\/web\/viewer\.html\?file=.*#page=1/);
    expect(src).not.toContain(' '); // 无裸空格（空格应已编码）
  });
});