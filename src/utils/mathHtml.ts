import katex from 'katex';

/**
 * 将含 $..$ / $$..$$ 的文本渲染为 HTML（行内/块级公式用 KaTeX）。
 * 公式先提取为占位符，再对文本做 HTML 转义，最后恢复公式并渲染，
 * 避免 >、& 等字符被转义为 &gt;、&amp; 导致 KaTeX 解析失败。
 *
 * 白名单策略保护安全 HTML 标签：
 * - <img> 图片标签
 * - <pre>/<code> 代码块
 * - <table>/<thead>/<tbody>/<tr>/<th>/<td> 表格
 * - <br>/<hr>
 *
 * 转义规则：
 * - \$ 在公式外 → 字面 $ 符号（不作为公式定界符）
 * - \$ 在公式内 → KaTeX 的 \$ 命令，渲染为 $
 */
export function renderMathHtml(text: string): string {
  if (!text) return '';

  let html = text;

  // ── Step -1: 保护转义的 \$，避免被当作公式定界符 ──
  // \$ 在文本中表示字面美元符号 $。在处理 $ 定界符之前，
  // 先将所有 \$ 替换为不含 $ 的占位符，防止正则把它误当作公式边界。
  // 之后：公式内的占位符还原为 \$（KaTeX 命令），公式外的还原为 $（字面量）。
  const ESCAPED_DOLLAR_PH = '\x01EDOLLAR\x01';
  html = html.replace(/\\\$/g, ESCAPED_DOLLAR_PH);

  // ── Step 0: 标准化 img 标签 ──
  html = html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_, src) => {
    return `<img src="${src}" style="max-width:100%;border-radius:8px;margin:8px 0" class="img-zoomable" />`;
  });
  html = html.replace(/<br\s*\/?>/gi, '\n');

  // ── Step 0.2: 将字面量 \n（反斜杠+n）转换为实际换行符 ──
  html = html.replace(/\\n/g, '\n');

  // ── Step 0.3: 将 markdown 代码围栏 ```lang\ncode``` 转换为 <pre><code> 标签 ──
  html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_match, lang, code) => {
    const langAttr = lang ? ` data-language="${lang}"` : '';
    return `<pre${langAttr} class="code-fence"><code>${code.trimEnd()}</code></pre>`;
  });

  // ── Step 0.5: 用占位符保护白名单标签 ──
  const preserved: string[] = [];
  const preserve = (tagHtml: string) => {
    preserved.push(tagHtml);
    return `%%PRESERVED_${preserved.length - 1}%%`;
  };

  html = html.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (fullMatch, inner) => {
    const langM = fullMatch.match(/data-language=["'](\w*)["']/);
    const lang = langM ? langM[1] : '';
    const langLabel = lang
      ? `<div class="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-[10px] font-mono text-gray-500 uppercase tracking-wider border-b border-gray-200 dark:border-gray-800">${lang}</div>`
      : '';
    return preserve(`${langLabel}<pre class="p-3 overflow-x-auto text-sm font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200">${inner}</pre>`);
  });
  html = html.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) =>
    preserve(`<code class="px-1.5 py-0.5 rounded text-sm font-mono bg-gray-100 dark:bg-gray-800 text-pink-600 dark:text-pink-400">${inner}</code>`)
  );
  html = html.replace(/<img\s+[^>]*\/?>/gi, (match) => preserve(match));
  html = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, inner) => {
    const rowCount = (inner.match(/<tr[\s>]/gi) || []).length;
    if (rowCount <= 1) {
      return preserve(`<table class="inline-table text-sm border-collapse" style="margin:4px 0;vertical-align:middle">${inner.replace(/<td/g, '<td style="border:1px solid var(--color-hairline,#d1d5db);padding:2px 8px"')}</table>`);
    }
    return preserve(`<div class="my-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800"><table class="w-full text-left border-collapse text-sm">${inner}</table></div>`);
  });
  html = html.replace(/<div[^>]*style=["'][^"']*text-align\s*:\s*center[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (_, content) =>
    preserve(`<div style="text-align:center">${content.trim()}</div>`)
  );
  html = html.replace(/<details[^>]*>([\s\S]*?)<\/details>/gi, (full) => {
    const summaryMatch = full.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
    const summary = summaryMatch ? summaryMatch[1].trim() : '详情';
    const inner = full.replace(/<\/?summary[^>]*>/gi, '').replace(/<\/?details[^>]*>/gi, '');
    return preserve(`<details style="margin:8px 0;padding:4px 8px;border:1px solid var(--color-hairline-soft,#e5e7eb);border-radius:6px;background:var(--color-surface,#f9fafb)"><summary style="cursor:pointer;font-size:12px;color:var(--color-steel,#6b7280)">${summary}</summary>${inner}</details>`);
  });

  // ── Step 0.6: MinerU <eq> 标签转换为 $...$ ──
  html = html.replace(/<eq>([\s\S]*?)<\/eq>/gi, (_, content) => `$${content}$`);

  // ── Step 0.7: 检测裸 LaTeX 模式（无 $ 定界符），自动包装 ──
  const protectedZones: string[] = [];
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => {
    protectedZones.push(m);
    return `%%XZONE${protectedZones.length - 1}X%%`;
  });
  html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (m) => {
    protectedZones.push(m);
    return `%%XZONE${protectedZones.length - 1}X%%`;
  });
  html = html.replace(/%%PRESERVED_\d+%%/g, (m) => {
    protectedZones.push(m);
    return `%%XZONE${protectedZones.length - 1}X%%`;
  });

  html = html.replace(
    /\\(?:frac|sqrt|overline|underline|overbrace|underbrace|sum|int|prod|lim|max|min|log|ln|sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|sinh|cosh|tanh|alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|sigma|phi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Omega|rightarrow|leftarrow|Rightarrow|Leftarrow|leftrightarrow|leq|geq|neq|approx|equiv|pm|mp|times|div|cdot|ldots|cdots|infty|partial|nabla|forall|exists|in|notin|subset|supset|cup|cap|emptyset|land|lor|lnot|oplus|otimes)(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}){0,2}/g,
    (match) => `$${match}$`
  );
  html = html.replace(
    /([A-Za-z0-9]+(?:_[^$\s{}]+|\^\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\^[^$\s{}]+))+/g,
    (match) => `$${match}$`
  );

  for (let i = protectedZones.length - 1; i >= 0; i--) {
    html = html.replace(`%%XZONE${i}X%%`, () => protectedZones[i]);
  }

  // ── Step 1: 提取公式 ──
  const formulas: string[] = [];
  const formulaPlaceholder = (latex: string, displayMode: boolean) => {
    formulas.push(latex);
    return `%%FORMULA_${formulas.length - 1}_${displayMode ? 'D' : 'I'}%%`;
  };

  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, latex) => {
    const restored = latex.trim().split(ESCAPED_DOLLAR_PH).join('\\$');
    return formulaPlaceholder(restored, true);
  });
  html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (_, latex) => {
    const restored = latex.trim().split(ESCAPED_DOLLAR_PH).join('\\$');
    return formulaPlaceholder(restored, false);
  });

  // ── Step 2: 公式外的占位符还原为字面 $ ──
  html = html.split(ESCAPED_DOLLAR_PH).join('$');

  // ── Step 3: 剥除其余 HTML 标签 ──
  html = html.replace(/<\/?(?:div|p|span|font|strong|b|i|em|u|center|a|ul|ol|li|h[1-6])[^>]*>/gi, '');

  // ── Step 4: HTML 转义 ──
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // ── Step 5: 恢复白名单标签（逆序） ──
  for (let i = preserved.length - 1; i >= 0; i--) {
    html = html.replace(`%%PRESERVED_${i}%%`, preserved[i]);
  }

  // ── Step 6: 渲染公式 ──
  html = html.replace(/%%FORMULA_(\d+)_(D|I)%%/g, (_, idx, mode) => {
    const latex = formulas[parseInt(idx)];
    const displayMode = mode === 'D';
    try {
      const rendered = katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: (context: { command?: string; url?: string }) => {
          if (context.command === '\\href' || context.command === '\\url') {
            return /^https?:|^mailto:/i.test(context.url || '');
          }
          return false;
        },
      });
      if (displayMode) {
        return `<div style="text-align:center;margin:8px 0;overflow-x:auto">${rendered}</div>`;
      }
      return `<span style="display:inline !important;text-align:left !important">${rendered}</span>`;
    } catch {
      return displayMode ? `$$${latex}$$` : `$${latex}$`;
    }
  });

  // ── Step 7: 换行 ──
  html = html.replace(/\n/g, '<br/>');
  return html;
}
