import { useMemo, useEffect, useRef } from 'react';
import { BookOpen } from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';
import { splitParagraphs } from '@/utils/passage';

interface PassagePaneProps {
  passage: string | null;
  passageHtml?: string;
  section: string;
  onBlankClick?: (blankNum: number) => void;
  scrollToParagraphIndex?: number;
}

/** 判断是否为完形填空（Use of English）— 原文含 _N_ 题号标记 */
function isClozePassage(passage: string): boolean {
  return /_\d+_/.test(passage);
}

/**
 * 渲染完形填空 passage：
 * 1. 先用占位符保护 _N_ 标记，避免被 renderMathHtml 误识别为 LaTeX 下标
 * 2. 调 renderMathHtml 处理公式/HTML
 * 3. 还原占位符为序号徽章
 *
 * 占位符使用 CLZBLANKNCLZ 格式（纯字母，不含 %/$ 等会被 KaTeX 识别的特殊字符）
 */
function renderClozePassage(text: string): string {
  const blanks: string[] = [];
  // _N_ → CLZBLANK{idx}CLZ（纯字母占位符，不会被 renderMathHtml 当作 LaTeX）
  const protected_ = text.replace(/_(\d+)_/g, (_, n) => {
    blanks.push(n);
    return `CLZBLANK${blanks.length - 1}CLZ`;
  });
  let html = renderMathHtml(protected_);
  // 还原占位符为徽章
  html = html.replace(/CLZBLANK(\d+)CLZ/g, (_, idx) => {
    const n = blanks[parseInt(idx)];
    return `<span class="cloze-blank" data-blank="${n}">${n}</span>`;
  });
  return html;
}

export function PassagePane({
  passage,
  passageHtml,
  section,
  onBlankClick,
  scrollToParagraphIndex,
}: PassagePaneProps) {
  const paragraphs = useMemo(
    () => (passage ? splitParagraphs(passage, passageHtml) : []),
    [passage, passageHtml],
  );
  const isCloze = useMemo(() => (passage ? isClozePassage(passage) : false), [passage]);

  const containerRef = useRef<HTMLDivElement>(null);
  const lastScrolledRef = useRef<number | null>(null);

  // 点击委托：完形填空徽章
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onBlankClick) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains('cloze-blank')) {
        const n = target.getAttribute('data-blank');
        if (n) onBlankClick(parseInt(n, 10));
      }
    };
    el.addEventListener('click', handleClick);
    return () => el.removeEventListener('click', handleClick);
  }, [onBlankClick]);

  // 自动滚动到目标段落
  useEffect(() => {
    if (
      containerRef.current &&
      scrollToParagraphIndex !== undefined &&
      scrollToParagraphIndex >= 0 &&
      scrollToParagraphIndex !== lastScrolledRef.current
    ) {
      const target = containerRef.current.querySelector(
        `[data-paragraph-index="${scrollToParagraphIndex}"]`
      ) as HTMLElement | null;
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        lastScrolledRef.current = scrollToParagraphIndex;
      }
    }
  }, [scrollToParagraphIndex, paragraphs]);

  if (!passage) return null;

  return (
    <div
      ref={containerRef}
      className="overflow-y-auto rounded-lg border"
      style={{
        borderColor: 'var(--color-hairline)',
        backgroundColor: 'var(--color-surface)',
        maxHeight: 'calc(100vh - 140px)',
      }}
    >
      {/* 标题栏 */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-hairline)',
        }}
      >
        <div className="text-caption-bold flex items-center gap-2" style={{ color: 'var(--color-steel)' }}>
          <BookOpen size={14} />
          <span>{section || 'Reading Passage'}</span>
        </div>
      </div>

      {/* 正文区（完形填空与阅读理解统一布局，无段落号槽） */}
      <div className="py-4 px-5 text-body-md leading-loose" style={{ color: 'var(--color-ink)' }}>
        {paragraphs.map((p, i) => (
          <div
            key={i}
            data-paragraph-index={i}
            className="passage-paragraph"
            style={{
              marginBottom: '12px',
              whiteSpace: 'pre-line',
            }}
            dangerouslySetInnerHTML={{
              __html: isCloze ? renderClozePassage(p) : renderMathHtml(p),
            }}
          />
        ))}
      </div>
    </div>
  );
}
