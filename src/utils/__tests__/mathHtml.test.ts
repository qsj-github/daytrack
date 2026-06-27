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
});
