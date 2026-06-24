import { useMemo, useRef, useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';

interface PassagePaneProps {
  passage: string | null;
  passageHtml?: string;
  section: string;
  /** 当前题干引用的段落号（1-based），高亮对应行号与段落底色 */
  activeParagraph?: number;
}

/** 将 passage 按 \n\n 切分为段落；passageHtml 按 <p> 或 <br/><br/> 切分 */
function splitParagraphs(passage: string, passageHtml?: string): string[] {
  if (passageHtml) {
    const pTags = passageHtml.match(/<p[^>]*>[\s\S]*?<\/p>/gi);
    if (pTags && pTags.length > 0) return pTags;
    const byBr = passageHtml.split(/<br\s*\/?\s*>\s*<br\s*\/?\s*>/i);
    if (byBr.length > 1) return byBr;
  }
  return passage.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
}

/** 判断是否为完形填空（Use of English）— 原文含 _N_ 题号标记 */
function isClozePassage(passage: string): boolean {
  return /_\d+_/.test(passage);
}

/** 将完形填空的 _N_ 标记转换为醒目的序号徽章 HTML（在 renderMathHtml 之后调用） */
function renderClozeBlanks(html: string): string {
  // renderMathHtml 已处理完 HTML 转义和公式，此时 _N_ 仍是纯文本
  // _N_ → <span class="cloze-blank">N</span>
  return html.replace(/_(\d+)_/g, '<span class="cloze-blank" data-blank="$1">$1</span>');
}

export function PassagePane({ passage, passageHtml, section, activeParagraph }: PassagePaneProps) {
  const paragraphs = useMemo(
    () => (passage ? splitParagraphs(passage, passageHtml) : []),
    [passage, passageHtml],
  );
  const isCloze = useMemo(() => (passage ? isClozePassage(passage) : false), [passage]);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeParagraph && activeRef.current && typeof activeRef.current.scrollIntoView === 'function') {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeParagraph]);

  if (!passage) return null;

  const total = paragraphs.length;

  return (
    <div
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
        {/* 完形填空不显示段落计数（无段落概念）；阅读理解显示段落计数 */}
        {!isCloze && (
          <span className="text-micro" style={{ color: 'var(--color-steel)' }}>
            ¶ {activeParagraph || total}/{total}
          </span>
        )}
      </div>

      {/* 完形填空：无段落号槽，正文占满，_N_ 渲染为徽章 */}
      {isCloze ? (
        <div className="py-4 px-5 text-body-md leading-loose" style={{ color: 'var(--color-ink)' }}>
          {paragraphs.map((p, i) => (
            <div
              key={i}
              className="passage-paragraph"
              style={{
                marginBottom: '12px',
                whiteSpace: 'pre-line',
              }}
              dangerouslySetInnerHTML={{ __html: renderClozeBlanks(renderMathHtml(p)) }}
            />
          ))}
        </div>
      ) : (
        /* 阅读理解：段落号槽 + 正文，activeParagraph 高亮 */
        <div className="grid" style={{ gridTemplateColumns: '28px 1fr' }}>
          {/* 行号槽 */}
          <div
            className="border-r text-right text-caption-bold py-4 px-1"
            style={{
              borderColor: 'var(--color-hairline)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-steel)',
              lineHeight: '1.7',
            }}
          >
            {paragraphs.map((_, i) => {
              const n = i + 1;
              const isActive = activeParagraph === n;
              return (
                <div
                  key={i}
                  className={`passage-gutter-item ${isActive ? 'passage-gutter-active' : ''}`}
                  style={{
                    padding: '2px 4px',
                    borderRadius: '3px',
                    marginBottom: '8px',
                  }}
                >
                  {n}
                </div>
              );
            })}
          </div>

          {/* 正文 */}
          <div className="py-4 px-4 text-body-md leading-relaxed" style={{ color: 'var(--color-ink)' }}>
            {paragraphs.map((p, i) => {
              const n = i + 1;
              const isActive = activeParagraph === n;
              return (
                <div
                  key={i}
                  ref={isActive ? activeRef : undefined}
                  className="passage-paragraph"
                  style={{
                    marginBottom: '8px',
                    padding: '4px 6px',
                    borderRadius: '3px',
                    backgroundColor: isActive ? 'var(--card-tint-mint)' : 'transparent',
                    transition: 'background-color 0.2s ease',
                    whiteSpace: 'pre-line',
                  }}
                  dangerouslySetInnerHTML={{ __html: renderMathHtml(p) }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
