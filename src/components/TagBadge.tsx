import { X, Tag } from 'lucide-react';
import { cn } from '../utils/cn';

const TAG_COLORS: Record<string, { bg: string; text: string }> = {
  blue:   { bg: 'var(--card-tint-sky)', text: 'var(--color-link-blue)' },
  green:  { bg: 'var(--card-tint-mint)', text: 'var(--color-success)' },
  red:    { bg: 'var(--card-tint-rose)', text: 'var(--color-error)' },
  yellow: { bg: 'var(--card-tint-yellow)', text: 'var(--color-charcoal)' },
  purple: { bg: 'var(--card-tint-lavender)', text: 'var(--color-brand-purple-800)' },
  pink:   { bg: 'var(--card-tint-rose)', text: 'var(--color-brand-pink-deep)' },
  gray:   { bg: 'var(--card-tint-gray)', text: 'var(--color-slate)' },
};

interface TagBadgeProps {
  tagName: string;
  color?: string;
  onRemove?: () => void;
  showIcon?: boolean;
}

export function TagBadge({ tagName, color = 'blue', onRemove, showIcon = false }: TagBadgeProps) {
  const styles = TAG_COLORS[color] || TAG_COLORS.gray;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-caption-bold'
      )}
      style={{
        backgroundColor: styles.bg,
        color: styles.text,
      }}
    >
      {showIcon && <Tag size={10} />}
      {tagName}
      {onRemove && (
        <button
          onClick={e => { e.stopPropagation(); onRemove(); }}
          className="ml-0.5 hover:opacity-70 rounded-sm p-0.5"
          title="移除标签"
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}
