import { useMemo, useEffect, useRef } from 'react';
import { BookOpen } from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';
import { splitParagraphs } from '@/utils/passage';

interface PassagePaneProps {
  passage: string | null;
  passageHtml?: string;
  section: string;
  onBlankClick?: (blankNum: number) => void;
  /** 当前作答的空格序号（完形填空），高亮对应徽章 */
  activeBlank?: number;
  /** 联动高亮的目标段落索引（0-based，A2 锚点联动；null/undefined = 不高亮） */
  activeParagraph?: number | null;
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
function renderClozePassage(text: string, activeBlank?: number): string {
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
    const cls = activeBlank !== undefined && Number(n) === activeBlank
      ? 'cloze-blank active'
      : 'cloze-blank';
    return `<span class="${cls}" data-blank="${n}">${n}</span>`;
  });
  return html;
}

export function PassagePane({
  passage,
  passageHtml,
  section,
  onBlankClick,
  activeBlank,
  activeParagraph,
}: PassagePaneProps) {
  const paragraphs = useMemo(
    () => (passage ? splitParagraphs(passage, passageHtml) : []),
    [passage, passageHtml],
  );
  const isCloze = useMemo(() => (passage ? isClozePassage(passage) : false), [passage]);

  const containerRef = useRef<HTMLDivElement>(null);
  const paragraphRefs = useRef<(HTMLDivElement | null)[]>([]);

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

  // A2 锚点联动：activeParagraph 变化时把目标段落平滑滚入视口中央
  useEffect(() => {
    if (activeParagraph == null) return;
    const el = paragraphRefs.current[activeParagraph];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeParagraph]);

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
      {/* 标题栏（内容与正文同宽对齐） */}
      <div
        className="sticky top-0 z-10 border-b"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-hairline)',
        }}
      >
        <div className="w-full max-w-3xl flex items-center justify-between px-5 py-3">
          <div className="text-caption-bold flex items-center gap-2" style={{ color: 'var(--color-steel)' }}>
            <BookOpen size={14} />
            <span>{section || 'Reading Passage'}</span>
          </div>
        </div>
      </div>

      {/* 正文区（限宽靠左：与底部上一题/下一题栏左对齐，行宽舒适） */}
      <div className="py-4 w-full max-w-3xl px-5 text-body-md leading-loose" style={{ color: 'var(--color-ink)' }}>
        {paragraphs.map((p, i) => (
          <div
            key={i}
            ref={(el) => { paragraphRefs.current[i] = el; }}
            data-paragraph-index={i}
            data-para={i + 1}
            className={`passage-paragraph${i === activeParagraph ? ' paragraph-active' : ''}`}
            style={{
              marginBottom: '12px',
              whiteSpace: 'pre-line',
            }}
            dangerouslySetInnerHTML={{
              __html: isCloze ? renderClozePassage(p, activeBlank) : renderMathHtml(p),
            }}
          />
        ))}
      </div>
    </div>
  );
}
