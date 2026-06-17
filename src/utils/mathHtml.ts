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
 */
export function renderMathHtml(text: string): string {
  if (!text) return '';

  let html = text;

  // ── Step 0: 标准化 img 标签 ──
  html = html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_, src) => {
    return `<img src="${src}" style="max-width:100%;border-radius:8px;margin:8px 0" class="img-zoomable" />`;
  });
  html = html.replace(/<br\s*\/?>/gi, '\n');

  // ── Step 0.5: MinerU <eq> 标签转换为 $...$ ──
  html = html.replace(/<eq>([\s\S]*?)<\/eq>/gi, (_, content) => `$${content}$`);

  // ── Step 0.6: 检测裸 LaTeX 模式（无 $ 定界符），自动包装 ──
  // 先标记已有的 $..$ 区域，避免重复包装（占位符避免含 _ 或 \ 防止被误匹配）
  const protectedZones: string[] = [];
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => {
    protectedZones.push(m);
    return `%%XZONE${protectedZones.length - 1}X%%`;
  });
  html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (m) => {
    protectedZones.push(m);
    return `%%XZONE${protectedZones.length - 1}X%%`;
  });

  // 检测 \command{...}{...} 等裸 LaTeX 命令
  html = html.replace(
    /\\(?:frac|sqrt|overline|underline|overbrace|underbrace|sum|int|prod|lim|max|min|log|ln|sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|sinh|cosh|tanh|alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|sigma|phi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Omega|rightarrow|leftarrow|Rightarrow|Leftarrow|leftrightarrow|leq|geq|neq|approx|equiv|pm|mp|times|div|cdot|ldots|cdots|infty|partial|nabla|forall|exists|in|notin|subset|supset|cup|cap|emptyset|land|lor|lnot|oplus|otimes)(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}){0,2}/g,
    (match) => `$${match}$`
  );
  // 检测 x_{...} 或 x^{...} 模式（如 S_{AC}=0, F_{15}）
  html = html.replace(
    /([A-Za-z0-9]+(?:_[^$\s{}]+|\^\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\^[^$\s{}]+))+/g,
    (match) => `$${match}$`
  );

  // 恢复已保护的区域（用函数避免 $ 被当作替换特殊符号）
  for (let i = protectedZones.length - 1; i >= 0; i--) {
    html = html.replace(`%%XZONE${i}X%%`, () => protectedZones[i]);
  }

  // ── Step 1: 提取公式，防止后续转义破坏 LaTeX ──
  const formulas: string[] = [];
  const formulaPlaceholder = (latex: string, displayMode: boolean) => {
    formulas.push(latex);
    return `%%FORMULA_${formulas.length - 1}_${displayMode ? 'D' : 'I'}%%`;
  };

  // $$...$$ 块级公式（先提取，避免与 $...$ 冲突）
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, latex) => formulaPlaceholder(latex.trim(), true));
  // $...$ 行内公式
  html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (_, latex) => formulaPlaceholder(latex.trim(), false));

  // ── Step 0.7: 将字面量 \n（反斜杠+n，charCode 92+110）转换为实际换行符 ──
  // 必须在 Step 2（保护 table 标签）之前执行，否则 table 内容中的 \n 会被原样保留
  html = html.replace(/\\n/g, '\n');

  // ── Step 2: 用占位符保护白名单标签（pre/code/img/table），防止转义破坏 ──
  const preserved: string[] = [];
  const preserve = (tagHtml: string) => {
    preserved.push(tagHtml);
    return `%%PRESERVED_${preserved.length - 1}%%`;
  };

  // 保护 <pre>...</pre> 代码块
  html = html.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) =>
    preserve(`<pre class="p-3 overflow-x-auto text-sm font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200">${inner}</pre>`)
  );
  // 保护 <code>...</code> 行内代码
  html = html.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) =>
    preserve(`<code class="px-1.5 py-0.5 rounded text-sm font-mono bg-gray-100 dark:bg-gray-800 text-pink-600 dark:text-pink-400">${inner}</code>`)
  );
  // 保护 <img> 标签
  html = html.replace(/<img\s+[^>]*\/?>/gi, (match) => preserve(match));
  // 保护 <table>...</table> 完整表格
  // 简单表格（≤1行）内联渲染，不加重型容器
  html = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, inner) => {
    const rowCount = (inner.match(/<tr[\s>]/gi) || []).length;
    if (rowCount <= 1) {
      return preserve(`<table class="inline-table text-sm border-collapse" style="margin:4px 0;vertical-align:middle">${inner.replace(/<td/g, '<td style="border:1px solid var(--color-hairline,#d1d5db);padding:2px 8px"')}</table>`);
    }
    return preserve(`<div class="my-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800"><table class="w-full text-left border-collapse text-sm">${inner}</table></div>`);
  });
  // 保护 text-align:center 的 div
  html = html.replace(/<div[^>]*style=["'][^"']*text-align\s*:\s*center[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (_, content) =>
    preserve(`<div style="text-align:center">${content.trim()}</div>`)
  );

  // ── Step 3: 剥除其余 HTML 标签 ──
  html = html.replace(/<\/?(?:div|p|span|font|strong|b|i|em|u|center|a|ul|ol|li|h[1-6])[^>]*>/gi, '');

  // ── Step 4: HTML 转义（公式已被提取，不受影响）──
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // ── Step 5: 恢复白名单标签（逆序，避免嵌套占位符未替换） ──
  for (let i = preserved.length - 1; i >= 0; i--) {
    html = html.replace(`%%PRESERVED_${i}%%`, preserved[i]);
  }

  // ── Step 6: 渲染公式 ──
  html = html.replace(/%%FORMULA_(\d+)_(D|I)%%/g, (_, idx, mode) => {
    const latex = formulas[parseInt(idx)];
    const displayMode = mode === 'D';
    try {
      const rendered = katex.renderToString(latex, { displayMode, throwOnError: false, trust: true });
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
