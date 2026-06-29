import { useMemo } from 'react';
import { renderMathHtml } from '@/utils/mathHtml';
import type { TextbookChunk } from '@/types';

interface Props {
  chunk: TextbookChunk;
}

export function ChunkCard({ chunk }: Props) {
  // 强制走 renderMathHtml：白名单 HTML + KaTeX + 字符转义
  // 不直接 dangerouslySetInnerHTML 原始 markdown，防 XSS
  const html = useMemo(() => renderMathHtml(chunk.text), [chunk.text]);

  return (
    <div
      className="chunk-content text-body-md leading-7"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
