import { Link } from 'react-router-dom';
import { FileText, ExternalLink, Tag } from 'lucide-react';
import { type StudyMaterial } from '../types';
import { useTaskStore } from '../store/useTaskStore';

interface MaterialCardProps {
  material: StudyMaterial;
  onEdit: (material: StudyMaterial) => void;
}

const DIFFICULTY_MAP = {
  beginner: { label: '入门', style: { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-brand-green)' } },
  intermediate: { label: '进阶', style: { backgroundColor: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' } },
  advanced: { label: '高级', style: { backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-brand-pink-deep)' } },
} as const;

const STATUS_MAP = {
  'not-started': { label: '未开始', style: { backgroundColor: 'var(--card-tint-gray)', color: 'var(--color-slate)' } },
  'in-progress': { label: '进行中', style: { backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' } },
  'completed': { label: '已完成', style: { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' } },
} as const;

const TAG_STYLES: Record<string, { bg: string; color: string }> = {
  blue:   { bg: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' },
  green:  { bg: 'var(--card-tint-mint)', color: 'var(--color-success)' },
  red:    { bg: 'var(--card-tint-rose)', color: 'var(--color-error)' },
  yellow: { bg: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' },
  purple: { bg: 'var(--card-tint-lavender)', color: 'var(--color-brand-purple-800)' },
  pink:   { bg: 'var(--card-tint-rose)', color: 'var(--color-brand-pink-deep)' },
  gray:   { bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' },
};

export function MaterialCard({ material, onEdit }: MaterialCardProps) {
  const { tags } = useTaskStore();
  const diff = DIFFICULTY_MAP[material.difficulty];
  const status = STATUS_MAP[material.status];

  return (
    <div className="card-base group" style={{ padding: '20px' }}>
      <div className="flex items-start gap-3">
        <div
          className="w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0"
          style={{
            backgroundColor: material.type === 'pdf' ? 'var(--card-tint-peach)' : 'var(--card-tint-sky)',
            color: material.type === 'pdf' ? 'var(--color-brand-orange)' : 'var(--color-link-blue)',
          }}
        >
          <FileText size={16} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Link
              to={`/material/${material.id}`}
              className="text-body-sm-medium truncate"
              style={{ color: 'var(--color-ink)' }}
            >
              {material.title}
            </Link>
            {material.type === 'article' && material.url && (
              <a
                href={material.url}
                target="_blank"
                rel="noopener noreferrer"
                className="opacity-0 group-hover:opacity-100 p-1 transition-opacity"
                style={{ color: 'var(--color-steel)' }}
              >
                <ExternalLink size={12} />
              </a>
            )}
          </div>

          {material.summary && (
            <p className="text-caption line-clamp-2 mb-2" style={{ color: 'var(--color-steel)' }}>
              {material.summary}
            </p>
          )}

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={diff.style}>
              {diff.label}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={status.style}>
              {status.label}
            </span>
            {material.tags.map(tagId => {
              const tag = tags.find(t => t.id === tagId);
              if (!tag) return null;
              const tagStyle = TAG_STYLES[tag.color] ?? { bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' };
              return (
                <span
                  key={tagId}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-sm text-caption-bold"
                  style={{ backgroundColor: tagStyle.bg, color: tagStyle.color }}
                >
                  {tag.name}
                </span>
              );
            })}
          </div>
        </div>

        <button
          onClick={() => onEdit(material)}
          className="opacity-0 group-hover:opacity-100 p-1 rounded-sm transition-all"
          style={{ color: 'var(--color-steel)' }}
        >
          <Tag size={12} />
        </button>
      </div>
    </div>
  );
}
