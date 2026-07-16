import { useEffect, useRef, useState } from 'react';
import { Network } from 'lucide-react';
import DOMPurify from 'isomorphic-dompurify';

const _MERMAID_SVG_PURIFY_CONFIG = {
  WHOLE_DOCUMENT: false,
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: ['style', 'title', 'desc'],
  ADD_ATTR: [
    'class', 'style', 'id', 'role', 'aria-label',
    'd', 'viewBox', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry',
    'x1', 'x2', 'y1', 'y2', 'points',
    'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity',
    'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline',
    'transform', 'marker-start', 'marker-end', 'marker-mid',
    'xmlns', 'xmlns:xlink',
    'href', 'xlink:href',
    'orient', 'markerUnits', 'markerWidth', 'markerHeight', 'refX', 'refY',
    'textLength', 'lengthAdjust',
  ],
  FORBID_TAGS: [
    'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select',
    'img', 'image', 'audio', 'video', 'source', 'canvas',
    'foreignobject', 'foreignObject',
    'math',
    'base', 'link', 'meta',
  ],
  FORBID_ATTR: [
    'onclick', 'ondblclick', 'onmousedown', 'onmouseup', 'onmouseover', 'onmousemove', 'onmouseout',
    'onmouseenter', 'onmouseleave', 'onwheel',
    'onfocus', 'onblur', 'onfocusin', 'onfocusout',
    'onkeydown', 'onkeypress', 'onkeyup',
    'onsubmit', 'onreset', 'onchange', 'oninput', 'onselect',
    'onload', 'onerror', 'onabort', 'onloadstart', 'onloadend', 'onprogress',
    'onanimationstart', 'onanimationend', 'onanimationiteration',
    'ontransitionstart', 'ontransitionrun', 'ontransitionend', 'ontransitioncancel',
    'onpointerdown', 'onpointerup', 'onpointermove', 'onpointerover', 'onpointerout', 'onpointerenter', 'onpointerleave',
    'ontouchstart', 'ontouchend', 'ontouchmove', 'ontouchcancel',
    'oncopy', 'oncut', 'onpaste',
    'onmessage', 'onstorage', 'onhashchange', 'onpopstate', 'onbeforeunload', 'onunload',
    'onpageshow', 'onpagehide', 'onresize', 'onscroll', 'ondrag', 'ondrop',
    'action', 'formaction', 'src', 'poster', 'ping', 'srcdoc',
    'http-equiv', 'sandbox', 'allow',
  ],
  FORBID_CONTENTS: ['script'],
  ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: true,
  IN_PLACE: false,
};

/**
 * Mermaid 脑图渲染组件（安全加固版）
 *
 * 安全策略：
 *  1. securityLevel='strict'：禁用 Mermaid 内联 click 回调中的 JS 执行，HTML 标签转义为文本
 *  2. htmlLabels=false：彻底关闭 node/edge label 中的 HTML 解析（所有 label 以纯文本/SVG text 渲染）
 *  3. secure=true：阻止 %%{init:{...}}%% 指令覆盖安全敏感配置（fontFamily/themeCSS 等）
 *  4. deterministicIds：避免基于时间戳/随机数的 id 导致的侧信道和 id 冲突问题
 *  5. 渲染结果经过 DOMPurify 二次清洗（defense-in-depth），严格只允许 SVG 白名单标签/属性
 *  6. 不调用 bindFunctions：即使 mermaid 在 strict 模式下也会返回空函数，主动跳过以避免事件绑定
 *
 * 业务兼容说明：
 *  - 现有题库 Mermaid 图均为 graph TD/LR 纯文本节点 + "-->" 连线，无 HTML label、无 click 跳转
 *  - htmlLabels=false 下节点内的换行（\n）由 mermaid 自动转为 <tspan dy>，无需 HTML <br>
 */
export function MermaidBlock({ code, className = '' }: { code: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class') {
          setIsDark(document.documentElement.classList.contains('dark'));
        }
      });
    });

    observer.observe(document.documentElement, { attributes: true });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!code || !containerRef.current) return;

    let mounted = true;

    const renderDiagram = async () => {
      try {
        const mermaid = (await import('mermaid')).default;

        // 【M-3 全量加固】Mermaid 安全初始化配置
        // 每次 render 前重新 initialize，避免主题切换/多次调用时配置被污染
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          // 关键：strict 模式禁用 click 回调 JS 执行、转义 HTML 标签
          securityLevel: 'strict',
          // 关键：阻止 %%{init:}%% 指令覆盖安全配置（fontFamily/themeCSS 等注入面）
          secure: true,
          // 关键：全局禁用 HTML labels（节点/边标签不解析 HTML）
          htmlLabels: false,
          // 使用确定性 id，减少 DOM id 熵泄漏并避免异步并发渲染冲突
          deterministicIds: true,
          // 各图类型显式关闭 HTML 标签解析
          flowchart: { htmlLabels: false, useMaxWidth: true },
          mindmap: { padding: 20, useMaxWidth: true, htmlLabels: false },
          sequence: { htmlLabels: false, useMaxWidth: true },
          gantt: { useMaxWidth: true },
        } as Parameters<typeof mermaid.initialize>[0]);

        const id = `mermaid-svg`;

        const { svg } = await mermaid.render(id, code);

        if (mounted && containerRef.current) {
          // 【defense-in-depth】对 mermaid 输出的 SVG 做 DOMPurify 白名单清洗，
          // 即使未来 mermaid 出现 strict 模式绕过，也无法注入 script/事件处理器/外域资源
          const cleanSvg = DOMPurify.sanitize(svg, _MERMAID_SVG_PURIFY_CONFIG);
          containerRef.current.innerHTML = cleanSvg;
          setError(null);
        }
      } catch (err) {
        console.error('Mermaid 渲染失败:', err);
        if (mounted) {
          setError('脑图渲染失败');
        }
      }
    };

    renderDiagram();

    return () => {
      mounted = false;
    };
  }, [code, isDark]);

  if (!code) {
    return (
      <div className={`flex items-center justify-center p-8 text-gray-400 ${className}`}>
        <div className="text-center">
          <Network size={32} className="mx-auto mb-2 opacity-50" />
          <p className="text-sm">暂无脑图内容</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center p-4 text-red-500 ${className}`}>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-x-auto p-4 bg-gray-50 dark:bg-gray-800 rounded-xl ${className}`}
    />
  );
}
