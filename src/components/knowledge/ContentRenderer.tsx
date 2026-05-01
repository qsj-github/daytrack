import type { KnowledgePointBlock } from '../../types';

interface ContentRendererProps {
  blocks: KnowledgePointBlock[];
}

function CalloutBox({ variant, content }: { variant: string; content: string }) {
  const styles: Record<string, { bg: string; border: string; icon: string }> = {
    info: { bg: 'bg-blue-50 dark:bg-blue-900/20', border: 'border-blue-200 dark:border-blue-800', icon: '💡' },
    warning: { bg: 'bg-amber-50 dark:bg-amber-900/20', border: 'border-amber-200 dark:border-amber-800', icon: '⚠️' },
    tip: { bg: 'bg-green-50 dark:bg-green-900/20', border: 'border-green-200 dark:border-green-800', icon: '✨' },
  };
  const s = styles[variant] || styles.info;
  return (
    <div className={`p-4 ${s.bg} border ${s.border} rounded-2xl my-4`}>
      <div className="flex items-start gap-3">
        <span className="text-base mt-0.5">{s.icon}</span>
        <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed flex-1">{content}</p>
      </div>
    </div>
  );
}

export function ContentRenderer({ blocks }: ContentRendererProps) {
  return (
    <div className="space-y-4">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const level = block.level || 2;
            const Tag = `h${level}` as keyof JSX.IntrinsicElements;
            const sizeClass = level === 2 ? 'text-xl mt-8 mb-3' : level === 3 ? 'text-lg mt-6 mb-2' : 'text-base mt-4 mb-2';
            return (
              <Tag key={idx} className={`${sizeClass} font-black text-gray-900 dark:text-gray-100`}>
                {block.content}
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={idx} className="text-sm text-gray-700 dark:text-gray-300 leading-[1.8]">
                <span dangerouslySetInnerHTML={{ __html: block.content }} />
              </p>
            );
          case 'code':
            return (
              <div key={idx} className="my-4 rounded-2xl overflow-hidden border border-gray-100 dark:border-gray-800">
                {block.language && (
                  <div className="px-4 py-1.5 bg-gray-100 dark:bg-gray-800 border-b border-gray-100 dark:border-gray-800 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    {block.language}
                  </div>
                )}
                <pre className="p-4 bg-gray-950 dark:bg-black overflow-x-auto">
                  <code className="text-xs text-gray-300 font-mono leading-relaxed whitespace-pre">{block.content}</code>
                </pre>
              </div>
            );
          case 'formula':
            return (
              <div key={idx} className="my-4 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-2xl text-center">
                <span className="text-sm font-mono text-gray-800 dark:text-gray-200">{block.content}</span>
              </div>
            );
          case 'callout':
            return <CalloutBox key={idx} variant={block.variant || 'info'} content={block.content} />;
          case 'list':
            return (
              <div
                key={idx}
                className="my-3 text-sm text-gray-700 dark:text-gray-300 leading-[2]"
                dangerouslySetInnerHTML={{ __html: `<ul class="space-y-1 list-none">${block.content}</ul>` }}
              />
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
