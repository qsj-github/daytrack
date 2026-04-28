export async function knowledgeMarkdownToHtml(md: string): Promise<string> {
  let html = md;

  html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const escaped = escapeHtml(code.trim());
    return `<pre class="bg-gray-100 dark:bg-gray-800 p-4 rounded-xl overflow-x-auto text-sm my-3"><code>${escaped}</code></pre>`;
  });

  html = html.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 bg-gray-100 dark:bg-gray-800 rounded text-sm">$1</code>');

  html = html.replace(/^### (.+)$/gm, '<h3 class="text-lg font-bold mt-4 mb-2 text-gray-900 dark:text-gray-100">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 class="text-xl font-bold mt-5 mb-2 text-gray-900 dark:text-gray-100">$1</h2>');

  html = html.replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  html = html.replace(/^- (.+)$/gm, '<li class="ml-4 text-gray-700 dark:text-gray-300">$1</li>');
  html = html.replace(/(<li.*<\/li>\n?)+/g, (match) => `<ul class="list-disc my-2 space-y-1">${match}</ul>`);

  html = html.replace(/^---$/gm, '<hr class="my-4 border-gray-200 dark:border-gray-700" />');

  html = html.replace(/^(?!<[hplu\d]|<\/|$)(.+)$/gm, '<p class="my-2 leading-relaxed text-gray-700 dark:text-gray-300">$1</p>');

  return html;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
