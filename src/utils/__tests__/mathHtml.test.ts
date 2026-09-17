import { describe, it, expect } from 'vitest';
import { renderMathHtml } from '../mathHtml';

describe('renderMathHtml', () => {
  describe('inline math ($...$)', () => {
    it('should render inline math as span elements', () => {
      const result = renderMathHtml('当 $x > 0$ 时');
      expect(result).toContain('<span');
      expect(result).toContain('katex');
    });

    it('should not corrupt > in LaTeX before KaTeX', () => {
      const result = renderMathHtml("设 $f'(x) > f(x) > 0$");
      expect(result).toContain('katex');
      // KaTeX renders > as &gt; in HTML, which is correct
      expect(result).toContain('&gt;');
      // The formula should render successfully with the comparison operators
      expect(result).toContain('f</span>');
    });

    it('should not corrupt & in LaTeX before KaTeX', () => {
      const result = renderMathHtml('设 $a \\& b$');
      expect(result).toContain('katex');
      // KaTeX renders & as &amp; in HTML, which is correct
      expect(result).toContain('&amp;');
    });

    it('should render multiple inline formulas', () => {
      const result = renderMathHtml('当 $x > 0$ 时，$y < 1$');
      // Count formula placeholders rendered
      const formulaSpans = result.match(/display:inline !important/g);
      expect(formulaSpans?.length).toBe(2);
    });
  });

  describe('block math ($$...$$)', () => {
    it('should render block math as div elements', () => {
      const result = renderMathHtml('$$\\int_0^1 f(x) dx$$');
      expect(result).toContain('<div');
      expect(result).toContain('katex');
    });

    it('should center block math', () => {
      const result = renderMathHtml('$$x^2$$');
      expect(result).toContain('text-align:center');
    });
  });

  describe('HTML escaping safety', () => {
    it('should escape < in text outside formulas', () => {
      const result = renderMathHtml('a < b');
      expect(result).toContain('&lt;');
      expect(result).not.toMatch(/a < b/);
    });

    it('should escape & in text outside formulas', () => {
      const result = renderMathHtml('a & b');
      expect(result).toContain('&amp;');
    });

    it('should preserve HTML tags in formulas', () => {
      const result = renderMathHtml('$\\begin{pmatrix}1\\\\0\\end{pmatrix}$');
      expect(result).toContain('katex');
    });
  });

  describe('mixed content', () => {
    it('should handle text with inline and block math', () => {
      const result = renderMathHtml('已知 $x > 0$，则 $$\\int_0^x f(t)dt$$');
      expect(result).toContain('katex');
    });

    it('should handle formulas with complex LaTeX like \\frac', () => {
      const result = renderMathHtml('$\\frac{f(0)}{f(-1)} > e$');
      expect(result).toContain('katex');
      // KaTeX renders the fraction and > correctly
      expect(result).toContain('f(0)');
      expect(result).toContain('f(-1)');
    });
  });

  describe('2022 Q43 answer with \\overline', () => {
    it('should render display math with \\overline and \\cdot', () => {
      const answer = '（1）SF=$F_{15}$；\n\n加运算时，OF的逻辑表达式为：\n\n$$OF=\\overline{A_{15}}\\cdot\\overline{B_{15}}\\cdot F_{15}+A_{15}\\cdot B_{15}\\cdot\\overline{F_{15}}$$\n\n减运算时，OF的逻辑表达式为：\n\n$$OF=\\overline{A_{15}}\\cdot B_{15}\\cdot F_{15}+A_{15}\\cdot\\overline{B_{15}}\\cdot\\overline{F_{15}}$$';
      const result = renderMathHtml(answer);
      // Should have 3 rendered formulas (1 inline + 2 display)
      const formulaSpans = result.match(/katex/g);
      expect(formulaSpans?.length).toBeGreaterThanOrEqual(3);
      // No raw $ signs should remain visible
      expect(result).not.toContain('$F_{15}$');
      expect(result).not.toContain('$$OF=');
    });

    it('should render inline math $2^4=16$', () => {
      const result = renderMathHtml('GPRs中最多 $2^4=16$ 个通用寄存器');
      expect(result).toContain('katex');
      expect(result).not.toContain('$2^4=16$');
    });
  });

  describe('edge cases', () => {
    it('should handle empty string', () => {
      expect(renderMathHtml('')).toBe('');
    });

    it('should handle null/undefined', () => {
      expect(renderMathHtml(null as unknown as string)).toBe('');
      expect(renderMathHtml(undefined as unknown as string)).toBe('');
    });

    it('should handle text without formulas', () => {
      const result = renderMathHtml('plain text');
      expect(result).toBe('plain text');
    });
  });

  describe('literal \\n conversion vs LaTeX commands', () => {
    it('should not break \\neq command (bug fix: /\\\\n/ used to split it into newline + "eq")', () => {
      const result = renderMathHtml('若 $a \\neq b$，则下列正确的是');
      expect(result).toContain('katex');
      // KaTeX 成功渲染 \neq（mrel 关系符），不应把命令拆成换行+字母
      expect(result).toContain('mrel');
      expect(result).not.toContain('<br/>eq');
    });

    it('should not break \\nabla / \\nu commands', () => {
      const result = renderMathHtml('梯度 $\\nabla f$ 与自由度 $\\nu$');
      expect(result).toContain('∇');
      expect(result).toContain('ν');
    });

    it('should still convert literal \\n followed by non-letter to line break', () => {
      const result = renderMathHtml('第一行\\n第二行');
      expect(result).toContain('<br/>');
      expect(result).not.toContain('\\n');
    });
  });

  describe('preserved tag restoration with special replacement patterns', () => {
    it('should keep $& literal inside <pre> (bug fix: string replacement expanded it)', () => {
      const result = renderMathHtml('<pre>cost $& fees</pre>');
      expect(result).toContain('$&');
      expect(result).not.toContain('%%PRESERVED_');
    });

    it('should keep $$ literal inside <pre>', () => {
      const result = renderMathHtml('<pre>echo $$total</pre>');
      expect(result).toContain('$$total');
      expect(result).not.toContain('%%PRESERVED_');
    });
  });

  describe('table formulas (formula extraction before table preservation)', () => {
    it('should render $...$ formulas inside preserved <table> cells', () => {
      const result = renderMathHtml('<table><tr><td>面积为 $x^2$</td></tr></table>');
      expect(result).toContain('katex');
      expect(result).not.toContain('$x^2$');
    });

    it('should render formulas inside <details> blocks', () => {
      const result = renderMathHtml('<details><summary>详情</summary>其中 $a+b=c$</details>');
      expect(result).toContain('katex');
      expect(result).not.toContain('$a+b=c$');
    });
  });

  describe('code fence HTML escaping', () => {
    it('should preserve < in code blocks (not swallow as HTML tag)', () => {
      const result = renderMathHtml('```c\nfor(i=0;i<n;i++) x=i&&y;\n```');
      expect(result).toContain('<pre');
      expect(result).toContain('i&lt;n');
      expect(result).toContain('&amp;&amp;');
    });

    it('should not render $ inside code blocks as math', () => {
      const result = renderMathHtml('```bash\necho $HOME $PATH\n```');
      expect(result).toContain('$HOME');
      expect(result).not.toContain('katex');
    });
  });

  describe('unpaired dollar protection', () => {
    it('should not pair $ across blank lines', () => {
      const result = renderMathHtml('段落一含 $ 孤立符号\n\n段落二含 $ 孤立符号');
      expect(result).not.toContain('katex');
      // 两段文本都完整保留
      expect(result).toContain('段落一');
      expect(result).toContain('段落二');
    });
  });

  describe('inline format tags survive', () => {
    it('should keep <b>/<em>/<ul> tags in output', () => {
      const result = renderMathHtml('<b>关键点</b>与<em>强调</em>');
      expect(result).toContain('<b>关键点</b>');
      expect(result).toContain('<em>强调</em>');
    });

    it('should strip non-whitelist tags like <div>/<span>', () => {
      const result = renderMathHtml('<div>内容</div>');
      expect(result).toContain('内容');
      expect(result).not.toContain('<div>');
    });
  });

  describe('circled digits in formulas (KaTeX missing glyphs)', () => {
    it('should map ①②③ to textcircled instead of missing glyphs', () => {
      const result = renderMathHtml('$①②③$');
      expect(result).toContain('katex');
      // textcircled 结构而非空字形
      expect(result).toContain('textcircled');
    });

    it('should map circled digits ①-⑿ in mixed content', () => {
      const result = renderMathHtml('如 $S=①+②$ 所示，答案为 $④$');
      expect(result).toContain('textcircled');
      expect(result).not.toMatch(/[\u2460-\u2463]/);
    });

    it('should not touch circled digits outside formulas', () => {
      const result = renderMathHtml('下列选项 ①②③ 中正确的是');
      // 公式外的 ①②③ 是普通文本，保留原样
      expect(result).toContain('①②③');
    });
  });

  describe('currency $ mispairing guard (literal English text)', () => {
    it('should keep long English text between two $ signs as literal (currency mispairing)', () => {
      const text = 'It has made more than $1 billion acquisitions over the past five years, while revenue stands at $3.4 billion.';
      const result = renderMathHtml(text);
      // 不应被吞进公式
      expect(result).not.toContain('katex');
      expect(result).toContain('billion');
      expect(result).toContain('1');
    });

    it('should keep single unpaired $ as literal', () => {
      const result = renderMathHtml('The fee is about $5 per month.');
      expect(result).not.toContain('katex');
      expect(result).toContain('$5');
    });

    it('should NOT guard short math without LaTeX command chars', () => {
      // 合法纯文本数学公式：坐标对、O(n)
      const result1 = renderMathHtml('顶点集为 $(0,0),(1,0),(0,1),(1,1)$');
      expect(result1).toContain('katex');
      const result2 = renderMathHtml('时间复杂度为 $O(n)$');
      expect(result2).toContain('katex');
    });

    it('should still render real math with commands adjacent to currency text', () => {
      const result = renderMathHtml('设 $x > 0$，费用为 $5 且 $y < 1$');
      // $x > 0$ 与 $y < 1$ 是公式
      expect(result).toContain('katex');
    });
  });

  describe('pre line breaks', () => {
    it('should keep real newlines inside <pre> (no <br/> injection)', () => {
      const result = renderMathHtml('```c\nint a;\nint b;\n```');
      const preMatch = result.match(/<pre[\s\S]*?<\/pre>/);
      expect(preMatch).toBeTruthy();
      expect(preMatch![0]).toContain('\n');
      expect(preMatch![0]).not.toContain('<br/>');
    });
  });

  // 回归：2013 真题第 044 题（14 分大题）的 answer 曾被写成 []（空数组）。
  // 空数组在 JS 中是真值，会绕过调用方 `question.answer || '（数据缺失）'`
  // 的兜底，使本函数收到数组并在 `text.replace` 处抛 TypeError，
  // 导致自评面板（SelfGradingPanel）渲染期间崩溃。
  describe('非字符串输入的防御（防止脏数据崩溃渲染）', () => {
    it('数组输入不抛错且返回空串', () => {
      const bad = [] as unknown as string;
      expect(() => renderMathHtml(bad)).not.toThrow();
      expect(renderMathHtml(bad)).toBe('');
    });

    it('null / undefined / 数字 / 对象输入均返回空串', () => {
      expect(renderMathHtml(null as unknown as string)).toBe('');
      expect(renderMathHtml(undefined as unknown as string)).toBe('');
      expect(renderMathHtml(0 as unknown as string)).toBe('');
      expect(renderMathHtml({} as unknown as string)).toBe('');
    });
  });
});
