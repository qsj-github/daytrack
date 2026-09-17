import katex from 'katex';
// 【H-1】使用 DOMPurify（业界标准 HTML 净化库）替代自研正则，杜绝正则绕过风险
// isomorphic-dompurify 同时兼容浏览器和 Node.js/jsdom 测试环境
import DOMPurify from 'isomorphic-dompurify';

// 【H-1】白名单标签：仅保留业务渲染必需的结构化标签，其他标签一律移除
const _MATH_ALLOWED_TAGS = [
  'pre', 'code', 'img', 'br', 'hr',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'div', 'span', 'p',
  'details', 'summary',
  'strong', 'b', 'em', 'i', 'u', 'sub', 'sup',
  'ul', 'ol', 'li',
];

// 【H-1】白名单属性：仅保留安全的展示/样式属性，禁止所有 on* 事件属性（DOMPurify 默认禁止）
const _MATH_ALLOWED_ATTRS = [
  'src', 'alt', 'title', 'class', 'id', 'style',
  'colspan', 'rowspan', 'data-language',
  'width', 'height',
];

// Step 4 后允许"还原"为真实标签的行内格式标签（其余标签一律剥离/转义为字面文本）
const _INLINE_FORMAT_TAGS = 'strong|b|em|i|u|sub|sup|ul|ol|li';

// 【H-1】DOMPurify 初始化时统一配置，避免每次调用重复创建 hooks
let _purifyConfigured = false;
function _ensurePurifyConfigured() {
  if (_purifyConfigured) return;
  _purifyConfigured = true;
  // 【H-1】纵深防御钩子：强制校验 src/href 等 URI 属性的协议白名单
  // DOMPurify 默认已阻止 javascript:，此处额外显式校验，防御未来版本配置回退
  DOMPurify.addHook('afterSanitizeAttributes', (node: Element) => {
    const el = node as HTMLElement;
    // src 属性：仅允许 http:/https:/data:image（内嵌图片）/ 相对路径
    if (el.hasAttribute && el.hasAttribute('src')) {
      const src = el.getAttribute('src') || '';
      if (!/^(https?:|data:image\/|\/)/i.test(src)) {
        el.removeAttribute('src');
      }
    }
    // href 属性：仅允许 http:/https:/mailto:/ 相对路径（白名单内一般无 a 标签，作为兜底）
    if (el.hasAttribute && el.hasAttribute('href')) {
      const href = el.getAttribute('href') || '';
      if (!/^(https?:|mailto:|#|\/)/i.test(href)) {
        el.removeAttribute('href');
      }
    }
  });
}

/**
 * 【H-1】使用 DOMPurify 净化 HTML 片段，防止 XSS 绕过。
 * 覆盖范围：
 * 1. 移除所有非白名单标签（script/svg/iframe/object/embed/form/style/math 等危险标签）
 * 2. 移除所有 on* 事件处理器属性
 * 3. 阻止 javascript:/vbscript:/data:text/html 等危险伪协议
 * 4. 防御大小写变形、HTML 注释混淆、标签嵌套等正则无法覆盖的绕过手法
 *
 * @param html         要净化的 HTML 片段
 * @param contextTag   可选的父标签上下文（如 'table'），用于 tr/td 等需要特定父元素才能被 DOM 解析器正确保留的标签
 */
function _sanitizeHtml(html: string, contextTag?: string): string {
  _ensurePurifyConfigured();
  // 为需要特定父元素上下文的标签（如 tr/td 需要 table）包裹父标签，避免 DOM 解析器丢弃
  let wrapped = html;
  let unwrap: ((s: string) => string) | null = null;
  if (contextTag === 'table') {
    wrapped = `<table><tbody>${html}</tbody></table>`;
    unwrap = (s: string) => {
      const m = s.match(/<tbody[^>]*>([\s\S]*)<\/tbody>/i);
      return m ? (m[1] ?? '') : s.replace(/^<table[^>]*>|<\/table>$/gi, '');
    };
  }
  const sanitized = DOMPurify.sanitize(wrapped, {
    ALLOWED_TAGS: _MATH_ALLOWED_TAGS,
    ALLOWED_ATTR: _MATH_ALLOWED_ATTRS,
    // 禁止所有非白名单协议（DOMPurify 默认阻止 javascript:，此处显式声明确保不被配置覆盖）
    ALLOW_UNKNOWN_PROTOCOLS: false,
    FORBID_TAGS: ['script', 'style', 'svg', 'math', 'iframe', 'object', 'embed', 'form',
                  'input', 'button', 'textarea', 'select', 'canvas', 'video', 'audio',
                  'source', 'frame', 'frameset', 'applet', 'param', 'link', 'meta', 'base',
                  'template', 'slot'],
    WHOLE_DOCUMENT: false,
    RETURN_DOM: false,
    RETURN_DOM_FRAGMENT: false,
  });
  return unwrap ? unwrap(sanitized) : sanitized;
}

/**
 * 将含 $..$ / $$..$$ 的文本渲染为 HTML（行内/块级公式用 KaTeX）。
 * 公式先提取为占位符，再对文本做 HTML 转义，最后恢复公式并渲染，
 * 避免 >、& 等字符被转义为 &gt;、&amp; 导致 KaTeX 解析失败。
 *
 * 管线顺序（公式提取必须先于 table/details 保护，这样表格内的 $...$ 才能渲染；
 * 而 pre/code/img 必须在公式提取前保护，防止代码中的 $ 被误当公式）：
 *   \$ 保护 → 注释剥离 → img 标准化 → 代码围栏 → 保护 pre/code/img
 *   → <eq> 转换 → 提取公式（行内公式不跨空行）→ 保护 table/div/details
 *   → 裸 LaTeX 包裹 → 转义 → 还原格式标签 → 还原保护块 → 渲染公式 → 换行
 *
 * 转义规则：
 * - \$ 在公式外 → 字面 $ 符号（不作为公式定界符）
 * - \$ 在公式内 → KaTeX 的 \$ 命令，渲染为 $
 */
export function renderMathHtml(text: string): string {
  // 非字符串（数组/数字/对象/null）一律按空处理：脏数据（如被写成 [] 的
  // answer）为空数组时为真值，会绕过调用方 `x || '兜底'` 的判断并在此处
  // 由 text.replace 抛 TypeError，导致渲染期崩溃
  if (typeof text !== 'string' || !text) return '';

  let html = text;

  // ── Step -1: 保护转义的 \$，避免被当作公式定界符 ──
  // \$ 在文本中表示字面美元符号 $。在处理 $ 定界符之前，
  // 先将所有 \$ 替换为不含 $ 的占位符，防止正则把它误当作公式边界。
  // 之后：公式内的占位符还原为 \$（KaTeX 命令），公式外的还原为 $（字面量）。
  const ESCAPED_DOLLAR_PH = '\x01EDOLLAR\x01';
  html = html.replace(/\\\$/g, ESCAPED_DOLLAR_PH);

  // 【H-1】提前剥离 HTML 注释，防止注释混淆（如 o<!-- -->nerror）绕过正则标签匹配
  // 注释必须在所有标签正则匹配前移除，否则 <!--> 中的 > 会打断 [^>]* 匹配
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // ── Step 0: 标准化 img 标签 ──
  html = html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_, src) => {
    return `<img src="${src}" style="max-width:100%;border-radius:8px;margin:8px 0" class="img-zoomable" />`;
  });
  html = html.replace(/<br\s*\/?>/gi, '\n');

  // ── Step 0.2: 将字面量 \n（反斜杠+n）转换为实际换行符 ──
  // 负向前瞻排除 \neq/\nabla/\nu/\notin 等 LaTeX 命令（\n 后跟字母时是命令，不是换行符）
  html = html.replace(/\\n(?![a-zA-Z])/g, '\n');

  // ── Step 0.3: 将 markdown 代码围栏 ```lang\ncode``` 转换为 <pre><code> 标签 ──
  // 代码内容先做 HTML 转义：否则 C 代码中的 `i<n` 会在 DOMPurify 二次解析时被当作标签吞掉
  html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_match, lang, code) => {
    const langAttr = lang ? ` data-language="${lang}"` : '';
    const escaped = code.trimEnd()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<pre${langAttr} class="code-fence"><code>${escaped}</code></pre>`;
  });

  // ── Step 0.5a: 优先保护 pre/code/img ──
  // 这三类容器的内容不参与公式提取：代码里的 $PATH、$var 不能被渲染成公式，
  // 公式占位符也不能进入代码块破坏原样输出。
  const preserved: string[] = [];
  const preserve = (tagHtml: string) => {
    preserved.push(tagHtml);
    return `%%PRESERVED_${preserved.length - 1}%%`;
  };

  html = html.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (fullMatch, inner) => {
    // 【H-1】使用 DOMPurify 净化 pre 内部内容，移除危险标签和事件属性
    const safeInner = _sanitizeHtml(inner);
    const langM = fullMatch.match(/data-language=["'](\w*)["']/);
    const lang = langM ? (langM[1] ?? '') : '';
    const langLabel = lang
      ? `<div class="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-[10px] font-mono text-gray-500 uppercase tracking-wider border-b border-gray-200 dark:border-gray-800">${lang}</div>`
      : '';
    return preserve(`${langLabel}<pre class="p-3 overflow-x-auto text-sm font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200">${safeInner}</pre>`);
  });
  html = html.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => {
    // 【H-1】使用 DOMPurify 净化 code 内部内容
    const safeInner = _sanitizeHtml(inner);
    return preserve(`<code class="px-1.5 py-0.5 rounded text-sm font-mono bg-gray-100 dark:bg-gray-800 text-pink-600 dark:text-pink-400">${safeInner}</code>`);
  });
  // 【H-1】img 自闭合标签通过 DOMPurify 净化，剥离 onerror 等事件属性，过滤伪协议 src
  html = html.replace(/<img\s+[^>]*\/?>/gi, (match) => preserve(_sanitizeHtml(match)));

  // ── Step 0.6: MinerU <eq> 标签转换为 $...$ ──
  html = html.replace(/<eq>([\s\S]*?)<\/eq>/gi, (_, content) => `$${content}$`);

  // ── Step 1: 提取公式（先于 table/details 保护，使表格/折叠块内的公式可渲染）──
  // 行内公式不允许跨越空行：未配对的 $ 只会吞掉同一段落内的文本，
  // 不会把后续段落整段吞进公式（数据中出现 "$12 billion" 这类字面金额时安全）。
  const formulas: string[] = [];
  const formulaPlaceholder = (latex: string, displayMode: boolean) => {
    formulas.push(latex);
    return `%%FORMULA_${formulas.length - 1}_${displayMode ? 'D' : 'I'}%%`;
  };

  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, latex) => {
    const restored = latex.trim().split(ESCAPED_DOLLAR_PH).join('\\$');
    return formulaPlaceholder(restored, true);
  });
  html = html.replace(/\$(?!\$)((?:[^\n]|\n(?!\n))*?)\$/g, (match, latex) => {
    // 货币 $ 误配对守卫：提取内容不含任何 LaTeX 命令字符（\ ^ _ { }），
    // 且含 ≥2 个 3+ 字母英文单词 → 判定为字面文本（如英语阅读中的
    // "$1 billion ... $3.4 billion" 货币符号被误配对），原样保留不进公式。
    // 注意：不能按长度判断——实测题库中 $(0,0),(1,0)$ 等合法数学内容无命令字符且较长。
    const restored = latex.trim().split(ESCAPED_DOLLAR_PH).join('\\$');
    if (!/[\\^_{}]/.test(restored)) {
      const words = restored.match(/\b[a-zA-Z]{3,}\b/g);
      if (words && words.length >= 2) return match;
    }
    return formulaPlaceholder(restored, false);
  });

  // ── Step 0.5b: 保护白名单块级标签（其内部的公式此时已是占位符文本）──
  html = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, inner) => {
    // 【H-1】使用 DOMPurify 净化 table 内部内容，传入 table 上下文确保 tr/td 不被 DOM 解析器丢弃
    const safeInner = _sanitizeHtml(inner, 'table');
    const rowCount = (safeInner.match(/<tr[\s>]/gi) || []).length;
    if (rowCount <= 1) {
      return preserve(`<table class="inline-table text-sm border-collapse" style="margin:4px 0;vertical-align:middle">${safeInner.replace(/<td/g, '<td style="border:1px solid var(--color-hairline,#d1d5db);padding:2px 8px"')}</table>`);
    }
    return preserve(`<div class="my-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800"><table class="w-full text-left border-collapse text-sm">${safeInner}</table></div>`);
  });
  html = html.replace(/<div[^>]*style=["'][^"']*text-align\s*:\s*center[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (_, content) => {
    // 【H-1】使用 DOMPurify 净化居中 div 内部内容
    const safeContent = _sanitizeHtml(content.trim());
    return preserve(`<div style="text-align:center">${safeContent}</div>`);
  });
  html = html.replace(/<details[^>]*>([\s\S]*?)<\/details>/gi, (full) => {
    const summaryMatch = full.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
    // 【H-1】使用 DOMPurify 净化 summary 和 details 内部内容
    const rawSummary = summaryMatch ? (summaryMatch[1] ?? '').trim() : '详情';
    const summary = _sanitizeHtml(rawSummary);
    const rawInner = full.replace(/<\/?summary[^>]*>/gi, '').replace(/<\/?details[^>]*>/gi, '');
    const inner = _sanitizeHtml(rawInner);
    return preserve(`<details style="margin:8px 0;padding:4px 8px;border:1px solid var(--color-hairline-soft,#e5e7eb);border-radius:6px;background:var(--color-surface,#f9fafb)"><summary style="cursor:pointer;font-size:12px;color:var(--color-steel,#6b7280)">${summary}</summary>${inner}</details>`);
  });

  // ── Step 0.7: 检测裸 LaTeX 模式（无 $ 定界符），自动包装 ──
  // 公式与保护块此时均为占位符，先保护占位符再包裹，避免破坏其内容
  const protectedZones: string[] = [];
  html = html.replace(/%%PRESERVED_\d+%%|%%FORMULA_\d+_[DI]%%/g, (m) => {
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
    const zone = protectedZones[i];
    if (zone === undefined) continue;
    html = html.replace(`%%XZONE${i}X%%`, () => zone);
  }

  // ── Step 2: 公式外的占位符还原为字面 $ ──
  html = html.split(ESCAPED_DOLLAR_PH).join('$');

  // ── Step 3: 剥除其余 HTML 标签（内容保留）──
  // 格式标签（strong/b/em/i/u/sub/sup/ul/ol/li）不在此剥离，
  // 而是在 Step 4 转义后按白名单还原，从而在题目中保留粗体/列表等格式
  html = html.replace(/<\/?(?:div|p|span|font|center|a|h[1-6])[^>]*>/gi, '');

  // ── Step 4: HTML 转义 ──
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // ── Step 4.5: 还原白名单行内格式标签（转义后按精确标签名还原，无注入面）──
  html = html.replace(
    new RegExp(`&lt;(/?)(${_INLINE_FORMAT_TAGS})((?:\\s[^&<>]*)?)&gt;`, 'gi'),
    '<$1$2$3>'
  );

  // ── Step 5: 恢复白名单标签（逆序） ──
  // 必须用函数形式替换：replacement 字符串中的 $&、$$、$`、$' 具有特殊语义会被展开，
  // 导致含这些模式的 pre/code/table 内容损坏为字面 %%PRESERVED_N%%
  for (let i = preserved.length - 1; i >= 0; i--) {
    const inner = preserved[i];
    if (inner === undefined) continue;
    html = html.replace(`%%PRESERVED_${i}%%`, () => inner);
  }

  // ── Step 6: 渲染公式 ──
  html = html.replace(/%%FORMULA_(\d+)_(D|I)%%/g, (_, idx, mode) => {
    let latex = formulas[parseInt(idx)];
    const displayMode = mode === 'D';
    if (latex === undefined) return '';
    // 带圈数字 ①-⑳（U+2460-U+2473）在 KaTeX Main-Regular 字体中无字形，会渲染为空白；
    // 统一映射为 \textcircled{\!N\!}（KaTeX 实测可渲染，视觉近似原意）
    latex = latex.replace(/([\u2460-\u2473])/g, (_m, c: string) =>
      `\\textcircled{\\!${c.charCodeAt(0) - 0x245F}\\!}`);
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

  // ── Step 7: 换行（<pre> 内部保留真实换行，避免代码被改写为 <br/>）──
  html = html
    .split(/(<pre[\s\S]*?<\/pre>)/g)
    .map((seg, i) => (i % 2 === 1 ? seg : seg.replace(/\n/g, '<br/>')))
    .join('');
  return html;
}
