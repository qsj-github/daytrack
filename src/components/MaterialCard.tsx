import { Link } from 'react-router-dom';
import { FileText, ExternalLink, Tag } from 'lucide-react';
import { type StudyMaterial } from '../types';
import { useTaskStore } from '../store/useTaskStore';

interface MaterialCardProps {
  material: StudyMaterial;
  onEdit: (material: StudyMaterial) => void;
}

const DIFFICULTY_MAP = {
  beginner: { label: '入门', class: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' },
  intermediate: { label: '进阶', class: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' },
  advanced: { label: '高级', class: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' },
} as const;

const STATUS_MAP = {
  'not-started': { label: '未开始', class: 'bg-gray-100 text-gray-500' },
  'in-progress': { label: '进行中', class: 'bg-blue-100 text-blue-600' },
  'completed': { label: '已完成', class: 'bg-green-100 text-green-600' },
} as const;

const TAG_COLOR_OPTIONS = [
  { key: 'blue',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
];

export function MaterialCard({ material, onEdit }: MaterialCardProps) {
  const { tags } = useTaskStore();
  const diff = DIFFICULTY_MAP[material.difficulty];
  const status = STATUS_MAP[material.status];

  return (
    <div className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-md transition-all duration-200 group">
      <div className="flex items-start gap-3">
        {/* 图标 */}
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
          material.type === 'pdf'
            ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-500'
            : 'bg-blue-50 dark:bg-blue-900/20 text-blue-500'
        }`}>
          <FileText size={20} />
        </div>

        {/* 内容 */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Link
              to={`/material/${material.id}`}
              className="text-sm font-bold text-gray-900 dark:text-gray-100 hover:text-primary-600 truncate"
            >
              {material.title}
            </Link>
            {material.type === 'article' && material.url && (
              <a
                href={material.url}
                target="_blank"
                rel="noopener noreferrer"
                className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-primary-600 transition-opacity"
              >
                <ExternalLink size={14} />
              </a>
            )}
          </div>

          {/* 摘要 */}
          {material.summary && (
            <p className="text-xs text-gray-400 dark:text-gray-500 line-clamp-2 mb-2">
              {material.summary}
            </p>
          )}

          {/* 标签和元信息 */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${diff.class}`}>
              {diff.label}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${status.class}`}>
              {status.label}
            </span>
            {material.tags.map(tagId => {
              const tag = tags.find(t => t.id === tagId);
              if (!tag) return null;
              const colorOption = TAG_COLOR_OPTIONS.find(c => c.key === tag.color) || TAG_COLOR_OPTIONS[6];
              return (
                <span key={tagId} className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${colorOption.class}`}>
                  {tag.name}
                </span>
              );
            })}
          </div>
        </div>

        {/* 编辑按钮 */}
        <button
          onClick={() => onEdit(material)}
          className="opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-primary-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all"
        >
          <Tag size={14} />
        </button>
      </div>
    </div>
  );
}
