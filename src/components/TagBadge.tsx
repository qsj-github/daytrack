import { X, Tag } from 'lucide-react';
import { cn } from '../utils/cn';  // 假设有这个工具函数，如果没有需要创建

// 标签颜色映射（Tailwind 颜色名 → 实际样式）
const TAG_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  blue:   { bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-200' },
  green:  { bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-200' },
  red:    { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-200' },
  yellow: { bg: 'bg-yellow-100', text: 'text-yellow-700', border: 'border-yellow-200' },
  purple: { bg: 'bg-purple-100', text: 'text-purple-700', border: 'border-purple-200' },
  pink:   { bg: 'bg-pink-100',   text: 'text-pink-700',   border: 'border-pink-200' },
  gray:   { bg: 'bg-gray-100',   text: 'text-gray-700',   border: 'border-gray-200' },
};

interface TagBadgeProps {
  tagName: string;        // 标签名（显示用）
  color?: string;         // 颜色key，如 'blue'
  onRemove?: () => void;  // 点击 × 的回调（任务详情里移除标签时用）
  showIcon?: boolean;     // 是否显示 Tag 图标
}

export function TagBadge({ tagName, color = 'blue', onRemove, showIcon = false }: TagBadgeProps) {
  const styles = TAG_COLORS[color] || TAG_COLORS.gray;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border',
        styles.bg,
        styles.text,
        styles.border
      )}
    >
      {showIcon && <Tag size={10} />}
      {tagName}
      {onRemove && (
        <button
          onClick={e => { e.stopPropagation(); onRemove(); }}
          className="ml-0.5 hover:opacity-70 rounded-full p-0.5"
          title="移除标签"
        >
          <X size={12} />
        </button>
      )}
    </span>
  );
}
