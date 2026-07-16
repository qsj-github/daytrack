/**
 * 【H-1】DOMPurify 净化效果验证脚本
 * 运行方式: npx vitest run src/utils/__tests__/mathHtml.xss.test.ts
 */
import { describe, it, expect } from 'vitest';
import { renderMathHtml } from '../mathHtml';

describe('renderMathHtml XSS 防护验证 (DOMPurify)', () => {
  // 验收标准 1: <img src=x onerror=alert(1)> 无 onerror 属性
  it('应移除 img 的 onerror 事件属性', () => {
    const input = '<img src=x onerror=alert(1)>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/onerror/i);
    // onerror 被移除后 alert 不应作为可执行内容出现；可能以纯文本存在但不在脚本/事件上下文中
    expect(output).not.toMatch(/<script/i);
  });

  // 验收标准 2: <DIV ONCLICK="alert(1)"> 无 onclick 属性
  it('应移除 div 的 onclick 事件属性（大小写不敏感）', () => {
    const input = '<DIV ONCLICK="alert(1)">test</DIV>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/onclick/i);
  });

  // 验收标准 3: <table><svg onload=alert(1)><td onclick='alert(1)'> 标签与事件均移除
  it('应移除 svg 标签及内部 onload/onclick 事件属性', () => {
    const input = '<table><svg onload=alert(1)><td onclick=\'alert(1)\'>x</td></svg></table>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/<svg/i);
    expect(output).not.toMatch(/onload/i);
    expect(output).not.toMatch(/onclick/i);
  });

  // 验收标准 4: <a href="javascript:alert(1)"> 伪协议被移除或替换
  it('应移除 javascript: 伪协议 href', () => {
    const input = '<a href="javascript:alert(1)">link</a>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/javascript:/i);
  });

  // vbscript: 伪协议
  it('应移除 vbscript: 伪协议', () => {
    const input = '<img src="vbscript:alert(1)">';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/vbscript:/i);
    expect(output).not.toMatch(/on\w+=/i);
  });

  // data:text/html 伪协议
  it('应移除 data:text/html 伪协议（仅允许 data:image）', () => {
    const input = '<img src="data:text/html,<script>alert(1)</script>">';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/data:text\/html/i);
  });

  // script 标签：要么被 DOMPurify 移除（如果在白名单标签内），要么被 HTML 实体转义（在白名单外）
  it('应确保 script 标签不可执行', () => {
    const input = '<script>alert(1)</script>';
    const output = renderMathHtml(input);
    // script 标签不得作为可执行 HTML 标签存在（只能是 &lt;script&gt; 转义文本）
    expect(output).not.toMatch(/<script[\s>]/i);
  });

  // iframe 标签
  it('应移除 iframe 标签', () => {
    const input = '<iframe src="https://evil.com"></iframe>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/<iframe/i);
  });

  // object/embed/form 标签
  it('应移除 object/embed/form 危险标签', () => {
    const input = '<object data="x.swf"></object><embed src="x.swf"><form action="/x"></form>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/<object/i);
    expect(output).not.toMatch(/<embed/i);
    expect(output).not.toMatch(/<form/i);
  });

  // 验收标准 5: 正常白名单标签与公式正常保留
  it('应保留正常的 img 标签（http src）', () => {
    const input = '<img src="https://example.com/a.jpg" alt="图片">';
    const output = renderMathHtml(input);
    expect(output).toMatch(/<img/i);
    expect(output).toMatch(/https:\/\/example\.com\/a\.jpg/);
  });

  it('应正常渲染行内公式 $E=mc^2$', () => {
    const input = '质能方程 $E=mc^2$';
    const output = renderMathHtml(input);
    expect(output).toMatch(/katex/i);
  });

  it('应正常渲染块级公式 $$\\frac{a}{b}$$', () => {
    const input = '$$\\frac{a}{b}$$';
    const output = renderMathHtml(input);
    expect(output).toMatch(/katex/i);
  });

  it('应保留正常的 table 结构（tr/td）', () => {
    const input = '<table><tr><td>A</td><td>B</td></tr></table>';
    const output = renderMathHtml(input);
    expect(output).toMatch(/<table/i);
    expect(output).toMatch(/<td/i);
    expect(output).toMatch(/<tr/i);
  });

  it('应保留正常的 code 内容', () => {
    const input = '<code>const x = 1;</code>';
    const output = renderMathHtml(input);
    expect(output).toMatch(/<code/i);
    expect(output).toMatch(/const x = 1/);
  });

  // HTML 注释混淆绕过（mutation XSS 经典手法）：o<!-- -->nerror → onerror
  it('应防御 HTML 注释混淆攻击', () => {
    const input = '<img src="x" o<!-- -->nerror=alert(1)>';
    const output = renderMathHtml(input);
    // 注释提前剥离后 onerror 完整呈现，DOMPurify 应将其移除
    expect(output).not.toMatch(/onerror/i);
    expect(output).not.toMatch(/<script/i);
  });

  // 大小写变形绕过
  it('应防御大小写变形的事件属性', () => {
    const input = '<img src=x OnErRoR=alert(1)>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/onerror/i);
  });

  // 无引号事件属性
  it('应防御无引号的事件属性', () => {
    const input = '<img src=x onerror=alert(1)>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/onerror/i);
  });

  // 单引号事件属性
  it('应防御单引号包裹的事件属性', () => {
    const input = "<img src=x onerror='alert(1)'>";
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/onerror/i);
  });

  // svg onload 经典 XSS（svg 不在白名单内时会被 HTML 实体转义为纯文本，不可执行）
  it('应确保 svg 标签不可执行', () => {
    const input = '<svg onload=alert(1)>';
    const output = renderMathHtml(input);
    // svg 标签不得作为可执行 HTML 元素存在（只能是 &lt;svg&gt; 转义文本）
    expect(output).not.toMatch(/<svg[\s>]/i);
  });

  // details/summary 内的 XSS
  it('应净化 details/summary 内的事件属性', () => {
    const input = '<details ontoggle="alert(1)"><summary onclick="alert(2)">t</summary>x</details>';
    const output = renderMathHtml(input);
    expect(output).not.toMatch(/ontoggle/i);
    expect(output).not.toMatch(/onclick/i);
  });

  // data:image/ 合法内嵌图片应保留
  it('应允许 data:image/ 前缀的图片 src', () => {
    const input = '<img src="data:image/png;base64,iVBORw0KGgo=">';
    const output = renderMathHtml(input);
    expect(output).toMatch(/data:image\/png/);
  });
});
