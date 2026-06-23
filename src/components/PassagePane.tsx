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

export function PassagePane({ passage, passageHtml, section, activeParagraph }: PassagePaneProps) {
  const paragraphs = useMemo(
    () => (passage ? splitParagraphs(passage, passageHtml) : []),
    [passage, passageHtml],
  );
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeParagraph && activeRef.current && typeof activeRef.current.scrollIntoView === 'function') {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeParagraph]);

  if (!passage) return null;

  const total = paragraphs.length;
  const useHtml = !!passageHtml;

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
        <span className="text-micro" style={{ color: 'var(--color-steel)' }}>
          ¶ {activeParagraph || total}/{total}
        </span>
      </div>

      {/* 段落号槽 + 正文 */}
      <div className="grid" style={{ gridTemplateColumns: '32px 1fr' }}>
        {/* 行号槽 */}
        <div
          className="border-r text-right text-caption-bold py-4 px-1"
          style={{
            borderColor: 'var(--color-hairline)',
            backgroundColor: 'var(--color-surface)',
            color: 'var(--color-success)',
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
                ¶{n}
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
    </div>
  );
}
