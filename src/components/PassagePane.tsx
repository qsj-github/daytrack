import { useMemo } from 'react';
import { BookOpen } from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';

interface PassagePaneProps {
  passage: string | null;
  passageHtml?: string;
  section: string;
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

export function PassagePane({ passage, passageHtml, section }: PassagePaneProps) {
  const paragraphs = useMemo(
    () => (passage ? splitParagraphs(passage, passageHtml) : []),
    [passage, passageHtml],
  );
  const isCloze = useMemo(() => (passage ? isClozePassage(passage) : false), [passage]);

  if (!passage) return null;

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
      </div>

      {/* 正文区（完形填空与阅读理解统一布局，无段落号槽） */}
      <div className="py-4 px-5 text-body-md leading-loose" style={{ color: 'var(--color-ink)' }}>
        {paragraphs.map((p, i) => (
          <div
            key={i}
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
