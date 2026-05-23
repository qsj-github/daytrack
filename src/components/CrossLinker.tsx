import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Link2, X, Plus, ExternalLink } from 'lucide-react';
import { db } from '../lib/db';
import { useAuthStore } from '../store/useAuthStore';
import type { FeatureLink } from '../types';

interface CrossLinkerProps {
  sourceType: FeatureLink['sourceType'];
  sourceId: string;
}

const LINK_PRESETS: { label: string; path: string }[] = [
  { label: '刷题', path: '/practice' },
  { label: '错题本', path: '/wrong-note-summary' },
  { label: '知识图谱', path: '/knowledge' },
  { label: '任务', path: '/tasks' },
  { label: '知识库', path: '/materials' },
];

export function CrossLinker({ sourceType, sourceId }: CrossLinkerProps) {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const [links, setLinks] = useState<FeatureLink[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [customPath, setCustomPath] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  const loadLinks = async () => {
    try {
      const result = await db.featureLinks
        .where('[sourceType+sourceId]')
        .equals([sourceType, sourceId])
        .toArray();
      setLinks(result);
    } catch {
      setLinks([]);
    }
  };

  useEffect(() => {
    loadLinks();
  }, [sourceType, sourceId]);

  const addLink = async (path: string, label?: string) => {
    if (!currentUser) return;
    const id = crypto.randomUUID();
    const link: FeatureLink = {
      id,
      sourceType,
      sourceId,
      targetPath: path,
      targetLabel: label || path,
      createdAt: Date.now(),
    };
    await db.featureLinks.add(link);
    setLinks((prev) => [...prev, link]);
    setShowAdd(false);
    setCustomPath('');
    setCustomLabel('');
  };

  const removeLink = async (linkId: string) => {
    await db.featureLinks.delete(linkId);
    setLinks((prev) => prev.filter((l) => l.id !== linkId));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs text-gray-400">
          <Link2 size={12} />
          <span>关联链接</span>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* existing links */}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {links.map((link) => (
            <span
              key={link.id}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 group"
            >
              <Link
                to={link.targetPath}
                className="flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400"
              >
                {link.targetLabel || link.targetPath}
                <ExternalLink size={10} />
              </Link>
              <button
                onClick={() => removeLink(link.id)}
                className="opacity-0 group-hover:opacity-100 ml-0.5 text-gray-400 hover:text-red-500"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* add panel */}
      {showAdd && (
        <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700 space-y-2">
          <div className="flex flex-wrap gap-1">
            {LINK_PRESETS.map((preset) => (
              <button
                key={preset.path}
                onClick={() => addLink(preset.path, preset.label)}
                className="px-2 py-1 rounded text-xs bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-primary-400 hover:text-primary-600 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              placeholder="路径 (如 /doc/xxx)"
              className="flex-1 px-2 py-1 rounded text-xs border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-primary-400"
            />
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="标签"
              className="w-20 px-2 py-1 rounded text-xs border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-primary-400"
            />
            <button
              onClick={() => {
                if (customPath.trim()) addLink(customPath.trim(), customLabel.trim() || undefined);
              }}
              className="px-2 py-1 rounded text-xs bg-primary-500 text-white hover:bg-primary-600 transition-colors"
            >
              添加
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
