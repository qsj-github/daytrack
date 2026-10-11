import { useEffect, useMemo, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { db } from '../lib/db';
import type { StudyMaterial } from '../types';

interface MaterialLinkerProps {
  linkedIds: string[];
  onLink: (materialId: string) => void;
  onUnlink: (materialId: string) => void;
}

/**
 * 任务关联资料选择器（仿 WeaknessLinker）。
 * 数据源为资料库 materials 表；文本框按标题过滤候选。
 * linkedMaterialIds 的 link/unlink 由 useTaskStore 现成方法承担，本组件只做候选选择。
 */
export function MaterialLinker({ linkedIds, onLink, onUnlink }: MaterialLinkerProps) {
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    let cancelled = false;
    db.materials.toArray().then(list => {
      if (!cancelled) setMaterials(list);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const linkedSet = useMemo(() => new Set(linkedIds), [linkedIds]);

  const linkedMaterials = useMemo(() =>
    materials.filter(m => linkedSet.has(m.id)),
  [materials, linkedSet]);

  const available = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return materials
      .filter(m => !linkedSet.has(m.id))
      .filter(m => !kw || m.title.toLowerCase().includes(kw))
      .slice(0, 20);
  }, [materials, linkedSet, keyword]);

  return (
    <div className="space-y-3">
      <p className="text-caption-bold" style={{ color: 'var(--color-steel)' }}>关联资料</p>

      {linkedMaterials.length > 0 && (
        <div className="space-y-1.5">
          {linkedMaterials.map(m => (
            <div
              key={m.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-md"
              style={{ backgroundColor: 'var(--card-tint-sky)' }}
            >
              <span className="text-caption-bold flex-1 truncate" style={{ color: 'var(--color-primary-deep)' }}>
                {m.title}
              </span>
              <button
                onClick={() => onUnlink(m.id)}
                aria-label={`取消关联 ${m.title}`}
                className="hover:opacity-70"
                style={{ color: 'var(--color-steel)' }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {available.length > 0 && (
        <div className="space-y-1">
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索资料标题..."
            className="w-full px-2.5 py-1.5 rounded-md text-caption focus:outline-none"
            style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
          />
          <div className="max-h-40 overflow-y-auto space-y-1 rounded-md p-2" style={{ backgroundColor: 'var(--color-surface)' }}>
            {available.map(m => (
              <button
                key={m.id}
                onClick={() => onLink(m.id)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition-colors hover:opacity-80"
                style={{ color: 'var(--color-ink)' }}
              >
                <Link2 size={12} style={{ color: 'var(--color-steel)' }} />
                <span className="text-caption truncate">{m.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {available.length === 0 && linkedMaterials.length === 0 && (
        <p className="text-caption text-center py-3" style={{ color: 'var(--color-steel)' }}>
          {materials.length === 0 ? '资料库暂无资料' : '没有匹配的资料'}
        </p>
      )}
    </div>
  );
}
