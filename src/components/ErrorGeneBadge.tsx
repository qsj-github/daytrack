import { Info } from 'lucide-react';
import type { ErrorGeneCategory, ErrorGeneTag } from '../types';
import { ERROR_GENE_META } from '@/constants/errorGene';

interface ErrorGeneBadgeProps {
  category: ErrorGeneCategory;
  reason?: string;
  confidence?: number;
  showConfidence?: boolean;
  size?: 'sm' | 'md';
}

export function ErrorGeneBadge({ category, reason, confidence, showConfidence, size = 'md' }: ErrorGeneBadgeProps) {
  const meta = ERROR_GENE_META[category];
  if (!meta) return null;

  const isSm = size === 'sm';

  return (
    <div className="group relative">
      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${meta.bgColor} ${meta.color} ${isSm ? 'text-[10px]' : 'text-xs'} font-bold transition-all hover:shadow-sm`}>
        <span>{meta.icon}</span>
        <span>{meta.label}</span>
        {showConfidence && confidence !== undefined && (
          <span className={`opacity-60 ${isSm ? 'text-[9px]' : 'text-[10px]'}`}>
            {Math.round(confidence * 100)}%
          </span>
        )}
      </div>

      {(reason || meta.shortSuggestion) && (
        <div className="absolute z-10 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
          <div className="bg-gray-900 dark:bg-gray-700 text-white text-xs rounded-xl p-3 shadow-xl">
            <p className="font-bold mb-1">{meta.label}</p>
            <p className="opacity-80">{reason || meta.shortSuggestion}</p>
            <div className="absolute top-full left-1/2 -translate-x-1/2 w-2 h-2 bg-gray-900 dark:bg-gray-700 rotate-45 -mt-1" />
          </div>
        </div>
      )}
    </div>
  );
}

interface ErrorGeneTagListProps {
  genes: ErrorGeneTag[];
  max?: number;
}

export function ErrorGeneTagList({ genes, max = 3 }: ErrorGeneTagListProps) {
  const displayGenes = genes.slice(0, max);
  const remaining = genes.length - max;

  if (genes.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      <Info size={10} className="text-gray-400" />
      {displayGenes.map((gene) => (
        <ErrorGeneBadge
          key={gene.id}
          category={gene.category}
          reason={gene.reason}
          confidence={gene.confidence}
          size="sm"
        />
      ))}
      {remaining > 0 && (
        <span className="text-[10px] text-gray-400">+{remaining}</span>
      )}
    </div>
  );
}
