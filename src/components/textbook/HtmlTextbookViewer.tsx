import { useEffect, useRef, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import {
  loadTextbookContent,
  findBlockIndexForPage,
  findBlockIndexForSection,
  isChapterHeadingBlock,
  type MinerUBlock,
  type TextbookContent,
} from '@/services/textbookContent';
import { renderMathHtml } from '@/utils/mathHtml';
import DOMPurify from 'isomorphic-dompurify';

const IMAGE_BASE_PATH = '/data/textbooks/images';

function resolveImageUrl(imgPath: string, _subject: string): string {
  const filename = imgPath.replace(/^images\//, '');
  // 防止目录遍历与危险协议：
  // - 拒绝包含 .. 的路径（避免跳出静态资源目录）
  // - 拒绝绝对路径与协议前缀（避免 //evil.com 或 data: 等注入）
  // - 仅允许字母、数字、下划线、短横、点、斜杠（子目录）
  if (!filename) return '';
  if (filename.includes('..')) return '';
  if (filename.startsWith('/') || filename.startsWith('\\')) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(filename)) return '';
  if (!/^[a-zA-Z0-9_\-./]+$/.test(filename)) return '';
  return `${IMAGE_BASE_PATH}/${filename}`;
}

function ImageBlock({ src, caption, alt }: { src: string; caption?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) {
    return (
      <div className="textbook-image-placeholder">
        <span style={{ fontSize: 28 }}>📷</span>
        {caption && <span className="textbook-image-caption">{caption}</span>}
      </div>
    );
  }
  return (
    <div style={{ textAlign: 'center' }}>
      <img
        src={src}
        alt={alt || caption || '教材配图'}
        onError={() => setFailed(true)}
        style={{ maxWidth: '100%', height: 'auto' }}
        loading="lazy"
      />
      {caption && <div className="textbook-image-caption">{caption}</div>}
    </div>
  );
}

export interface HtmlTextbookViewerHandle {
  goToPage: (page: number) => void;
  goToSection: (sectionId: string) => void;
  getNumPages: () => number;
}

interface Props {
  subject: string;
  initialPage?: number;
  initialSectionId?: string;
  onError?: (msg: string) => void;
  onLoad?: (numPages: number) => void;
  onPageChange?: (page: number) => void;
  style?: React.CSSProperties;
}

function renderTextWithMath(text: string): string {
  return renderMathHtml(text);
}

function classifyTextBlock(text: string): {
  className: string;
  chapter?: string;
  section?: string;
  subsection?: string;
  isListNumber?: boolean;
} {
  const trimmed = text.trim();

  if (/^第\d+章/.test(trimmed)) {
    const m = trimmed.match(/^第(\d+)章/);
    return { className: 'textbook-chapter', chapter: m?.[1] };
  }

  if (/^\d+\.\d+\.\d+\s/.test(trimmed)) {
    const m = trimmed.match(/^(\d+\.\d+\.\d+)/);
    return { className: 'textbook-h4', subsection: m?.[1] };
  }

  if (/^\d+\.\d+\s/.test(trimmed)) {
    const m = trimmed.match(/^(\d+\.\d+)/);
    return { className: 'textbook-h3', section: m?.[1] };
  }

  if (/^[一二三四五六七八九十百]+[、．.]/.test(trimmed)) {
    return { className: 'textbook-h4' };
  }

  if (/^\d+[.、）)]\s*[A-D]/.test(trimmed)) {
    return { className: 'textbook-answer' };
  }

  if (/^[（(]\d+[）)]/.test(trimmed)) {
    return { className: 'textbook-p textbook-indent' };
  }

  if (/^注[：:]/.test(trimmed) || /^注意[：:]/.test(trimmed)) {
    return { className: 'textbook-note' };
  }

  return { className: 'textbook-p textbook-indent' };
}

function BlockRenderer({ block, idx }: { block: MinerUBlock; idx: number }) {
  const chapterNum = isChapterHeadingBlock(block);
  const dataAttrs: Record<string, string> = {
    'data-block-idx': String(idx),
    'data-page': String(block.pdfPage || 1),
  };
  if (chapterNum) dataAttrs['data-chapter'] = chapterNum;

  switch (block.type) {
    case 'text': {
      if (!block.text) return null;
      const info = classifyTextBlock(block.text);
      if (info.chapter) dataAttrs['data-chapter'] = info.chapter;
      if (info.section) dataAttrs['data-section'] = info.section;
      if (info.subsection) dataAttrs['data-subsection'] = info.subsection;

      if (info.className === 'textbook-chapter') {
        return (
          <h2 className="textbook-chapter textbook-block" {...dataAttrs}>
            {block.text}
          </h2>
        );
      }
      return (
        <div
          className={`${info.className} textbook-block`}
          {...dataAttrs}
          dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.text) }}
        />
      );
    }
    case 'header': {
      if (!block.text) return null;
      const info = classifyTextBlock(block.text);
      if (info.chapter) dataAttrs['data-chapter'] = info.chapter;
      if (info.section) dataAttrs['data-section'] = info.section;
      if (info.subsection) dataAttrs['data-subsection'] = info.subsection;

      if (info.className === 'textbook-chapter') {
        return (
          <h2 className="textbook-chapter textbook-block" {...dataAttrs}>
            {block.text}
          </h2>
        );
      }
      return (
        <div
          className={`${info.className} textbook-block`}
          {...dataAttrs}
          dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.text) }}
        />
      );
    }
    case 'list': {
      if (!block.list_items || block.list_items.length === 0) return null;
      const ordered = /^\d+[.、）)]/.test(block.list_items[0] || '');
      const Tag = ordered ? 'ol' : 'ul';
      return (
        <Tag className="textbook-list textbook-block" {...dataAttrs}>
          {block.list_items.map((item, i) => (
            <li
              key={i}
              dangerouslySetInnerHTML={{ __html: renderTextWithMath(item.replace(/^\d+[.、）)]\s*/, '')) }}
            />
          ))}
        </Tag>
      );
    }
    case 'equation':
    case 'interline_equation': {
      if (block.text) {
        return (
          <div className="textbook-equation textbook-block" {...dataAttrs}>
            <div
              style={{ overflowX: 'auto', textAlign: 'center' }}
              dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.text) }}
            />
          </div>
        );
      }
      if (block.content) {
        return (
          <div className="textbook-equation textbook-block" {...dataAttrs}>
            <div
              style={{ overflowX: 'auto', textAlign: 'center' }}
              dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.content) }}
            />
          </div>
        );
      }
      return null;
    }
    case 'chart': {
      const caption = block.chart_caption?.join(' ') || '';
      return (
        <div className="textbook-image textbook-block" {...dataAttrs}>
          <ImageBlock
            src={block.img_path ? resolveImageUrl(block.img_path, '') : ''}
            caption={caption || '图表'}
          />
        </div>
      );
    }
    case 'code': {
      if (!block.code_body) return null;
      const code = block.code_body.replace(/^```\w*\n?/, '').replace(/\n?```$/, '');
      return (
        <pre className="textbook-code textbook-block" {...dataAttrs}>
          <code>{code}</code>
        </pre>
      );
    }
    case 'table': {
      if (block.table_body) {
        const safeHtml = DOMPurify.sanitize(block.table_body, {
          ALLOWED_TAGS: ['table', 'thead', 'tbody', 'tr', 'th', 'td', 'br'],
          ALLOWED_ATTR: [],
        });
        return (
          <div
            className="textbook-table-wrapper textbook-block"
            {...dataAttrs}
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        );
      }
      if (block.img_path) {
        const caption = block.table_caption?.join(' ') || '';
        return (
          <div className="textbook-image textbook-block" {...dataAttrs}>
            <ImageBlock
              src={resolveImageUrl(block.img_path, '')}
              caption={caption || '表格'}
            />
          </div>
        );
      }
      return null;
    }
    case 'image': {
      const caption = block.image_caption?.join(' ') || '';
      return (
        <div className="textbook-image textbook-block" {...dataAttrs}>
          <ImageBlock
            src={block.img_path ? resolveImageUrl(block.img_path, '') : ''}
            caption={caption}
          />
        </div>
      );
    }
    case 'page_footnote': {
      if (!block.text) return null;
      return (
        <div className="textbook-footnote textbook-block" {...dataAttrs}>
          <span dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.text) }} />
        </div>
      );
    }
    case 'footer': {
      return null;
    }
    default: {
      if (block.text) {
        return (
          <p
            className="textbook-p textbook-block"
            {...dataAttrs}
            dangerouslySetInnerHTML={{ __html: renderTextWithMath(block.text) }}
          />
        );
      }
      return null;
    }
  }
}

export const HtmlTextbookViewer = forwardRef<HtmlTextbookViewerHandle, Props>(function HtmlTextbookViewer(
  { subject, initialPage = 1, initialSectionId, onError, onLoad, onPageChange, style },
  ref,
) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [content, setContent] = useState<TextbookContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentLoadedRef = useRef(false);

  const contentRef2 = useRef<TextbookContent | null>(null);

  useEffect(() => {
    contentRef2.current = content;
  }, [content]);

  const scrollToBlockIndex = useCallback((idx: number, behavior: ScrollBehavior = 'smooth') => {
    const container = scrollContainerRef.current;
    if (!container || !contentRef.current) return;
    const el = contentRef.current.querySelector(`[data-block-idx="${idx}"]`) as HTMLElement | null;
    if (!el) return;
    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const targetScroll = container.scrollTop + (elRect.top - containerRect.top) - 20;
    const safeScroll = Math.max(0, targetScroll);
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top: safeScroll, behavior });
    } else {
      container.scrollTop = safeScroll;
    }
  }, []);

  const scrollToPage = useCallback((page: number, behavior: ScrollBehavior = 'smooth') => {
    const c = contentRef2.current;
    if (!c) return;
    const idx = findBlockIndexForPage(c.blocks, page);
    scrollToBlockIndex(idx, behavior);
  }, [scrollToBlockIndex]);

  const scrollToSection = useCallback((sectionId: string, behavior: ScrollBehavior = 'smooth') => {
    const c = contentRef2.current;
    if (!c) return;
    const idx = findBlockIndexForSection(c.blocks, sectionId);
    if (idx >= 0) {
      scrollToBlockIndex(idx, behavior);
    } else {
      const sectionNum = sectionId.match(/(\d+\.\d+)/)?.[1];
      if (sectionNum) {
        const chapterNum = parseInt(sectionNum.split('.')[0], 10);
        const sectionInChapter = parseInt(sectionNum.split('.')[1], 10);
        let fallbackPage = 1;
        if (chapterNum >= 2) {
          fallbackPage = (chapterNum - 1) * 35 + (sectionInChapter - 1) * 8;
        } else {
          fallbackPage = Math.max(1, (sectionInChapter - 1) * 4);
        }
        const pageIdx = findBlockIndexForPage(c.blocks, fallbackPage);
        scrollToBlockIndex(pageIdx, behavior);
      }
    }
  }, [scrollToBlockIndex]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    contentLoadedRef.current = false;

    loadTextbookContent(subject)
      .then((data) => {
        if (cancelled) return;
        setContent(data);
        setLoading(false);
        contentLoadedRef.current = true;
        onLoad?.(data.totalPages);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!contentRef.current) return;
            let targetIdx = 0;
            if (initialSectionId) {
              targetIdx = findBlockIndexForSection(data.blocks, initialSectionId);
              if (targetIdx < 0) {
                targetIdx = findBlockIndexForPage(data.blocks, initialPage);
              }
            } else {
              targetIdx = findBlockIndexForPage(data.blocks, initialPage);
            }
            const el = contentRef.current.querySelector(`[data-block-idx="${targetIdx}"]`) as HTMLElement | null;
            if (el && scrollContainerRef.current) {
              const container = scrollContainerRef.current;
              const containerRect = container.getBoundingClientRect();
              const elRect = el.getBoundingClientRect();
              const targetScroll = container.scrollTop + (elRect.top - containerRect.top) - 20;
              const safeScroll = Math.max(0, targetScroll);
              if (typeof container.scrollTo === 'function') {
                container.scrollTo({ top: safeScroll, behavior: 'auto' });
              } else {
                container.scrollTop = safeScroll;
              }
            }
          });
        });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        onError?.(msg);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, onError, onLoad]);

  useEffect(() => {
    if (!contentLoadedRef.current || !content) return;
    if (initialSectionId) {
      requestAnimationFrame(() => scrollToSection(initialSectionId, 'auto'));
    } else {
      requestAnimationFrame(() => scrollToPage(initialPage, 'auto'));
    }
  }, [initialSectionId, initialPage, content, scrollToPage, scrollToSection]);

  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || !content) return;

    isScrollingRef.current = true;
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);

    scrollTimeoutRef.current = setTimeout(() => {
      isScrollingRef.current = false;
      if (!container || !container.isConnected) return;

      const blocks = container.querySelectorAll<HTMLElement>('.textbook-block[data-page]');
      const containerTop = container.getBoundingClientRect().top;
      let visiblePage = 1;

      for (const block of blocks) {
        const rect = block.getBoundingClientRect();
        const pageNum = parseInt(block.getAttribute('data-page') || '1', 10);
        if (rect.top <= containerTop + 100) {
          visiblePage = pageNum;
        } else {
          break;
        }
      }

      onPageChange?.(visiblePage);
    }, 100);
  }, [content, onPageChange]);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
        scrollTimeoutRef.current = null;
      }
    };
  }, []);

  useImperativeHandle(ref, () => ({
    goToPage: (page: number) => scrollToPage(page),
    goToSection: (sectionId: string) => scrollToSection(sectionId),
    getNumPages: () => content?.totalPages ?? 0,
  }), [scrollToPage, scrollToSection, content]);

  return (
    <div className="flex flex-col h-full w-full" style={{ background: '#f5f5f5', ...style }}>
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-auto"
        onScroll={handleScroll}
        style={{ background: '#e8e8e8' }}
      >
        {loading && (
          <div style={{ color: '#666', textAlign: 'center', padding: 40 }}>教材内容加载中...</div>
        )}
        {error && (
          <div style={{ color: '#d32f2f', textAlign: 'center', padding: 40 }}>加载失败: {error}</div>
        )}
        {content && (
          <div
            ref={contentRef}
            className="textbook-content"
          >
            {content.blocks.map((block, idx) => (
              <BlockRenderer key={idx} block={block} idx={idx} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
