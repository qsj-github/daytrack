import { BookOpen } from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';

interface PassagePaneProps {
  passage: string | null;
  passageHtml?: string;
  section: string;
}

export function PassagePane({ passage, passageHtml, section }: PassagePaneProps) {
  if (!passage) return null;

  return (
    <div className="overflow-y-auto rounded-lg border p-4" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)', maxHeight: 'calc(100vh - 140px)' }}>
      <div className="text-caption-bold mb-3 flex items-center gap-2" style={{ color: 'var(--color-steel)' }}>
        <BookOpen size={14} />
        <span>{section || 'Reading Passage'}</span>
      </div>
      <div
        className="text-body-md leading-relaxed"
        style={{ color: 'var(--color-ink)', whiteSpace: 'pre-line' }}
        dangerouslySetInnerHTML={{ __html: passageHtml || renderMathHtml(passage) }}
      />
    </div>
  );
}
