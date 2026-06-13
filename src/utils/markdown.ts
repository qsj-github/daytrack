/** Minimal markdown → HTML（bold, inline code, code blocks, line breaks） */
export function renderMarkdown(text: string): string {
  // HTML 实体转义 — 防止 XSS（必须在所有 markdown 转换之前）
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  // code blocks ```...```
  html = html.replace(
    /```(\w*)\n?([\s\S]*?)```/g,
    '<pre class="rounded-lg p-3 text-xs overflow-x-auto my-2" style="background:var(--color-surface);color:var(--color-ink);border:1px solid var(--color-hairline)"><code>$2</code></pre>',
  );
  // inline code `...`
  html = html.replace(
    /`([^`]+)`/g,
    '<code class="px-1 py-0.5 rounded text-xs" style="background:var(--color-surface);color:var(--color-primary)">$1</code>',
  );
  // bold **...**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // italic *...*
  html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
  // line breaks
  html = html.replace(/\n/g, '<br/>');
  return html;
}
