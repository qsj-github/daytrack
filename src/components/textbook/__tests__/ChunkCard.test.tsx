import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ChunkCard } from '../ChunkCard';
import type { TextbookChunk } from '@/types';

describe('ChunkCard', () => {
  const chunk: TextbookChunk = {
    id: 'test-1',
    text: '这是一段普通文本',
    section: '1.1',
    section_name: '测试',
    node_id: 'test',
  };

  it('渲染纯文本内容', () => {
    const { container } = render(<ChunkCard chunk={chunk} />);
    expect(container.textContent).toContain('这是一段普通文本');
  });

  it('转义 HTML 标签防止 XSS', () => {
    const maliciousChunk: TextbookChunk = {
      ...chunk,
      text: '<script>alert("xss")</script>正常文本',
    };
    const { container } = render(<ChunkCard chunk={maliciousChunk} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('正常文本');
  });

  it('渲染行内 LaTeX 公式', () => {
    const mathChunk: TextbookChunk = {
      ...chunk,
      text: '时间复杂度为 $O(n)$',
    };
    const { container } = render(<ChunkCard chunk={mathChunk} />);
    // KaTeX 渲染后会生成 .katex 类
    expect(container.querySelector('.katex')).not.toBeNull();
  });

  it('渲染块级 LaTeX 公式', () => {
    const mathChunk: TextbookChunk = {
      ...chunk,
      text: '公式：$$E = mc^2$$',
    };
    const { container } = render(<ChunkCard chunk={mathChunk} />);
    expect(container.querySelector('.katex')).not.toBeNull();
  });

  it('保留白名单 HTML 标签（<pre>, <code>）', () => {
    const codeChunk: TextbookChunk = {
      ...chunk,
      text: '<pre><code>int main() { return 0; }</code></pre>',
    };
    const { container } = render(<ChunkCard chunk={codeChunk} />);
    expect(container.querySelector('pre')).not.toBeNull();
    expect(container.querySelector('code')).not.toBeNull();
  });
});
