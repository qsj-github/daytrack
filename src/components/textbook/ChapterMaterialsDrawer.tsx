import { useState, useEffect } from 'react';
import { X, FileText, ExternalLink, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMaterialStore } from '@/store/useMaterialStore';
import { type StudyMaterial } from '@/types';

interface Props {
  nodeId: string;
  onClose: () => void;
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

function MaterialItem({ material }: { material: StudyMaterial }) {
  const diff = DIFFICULTY_MAP[material.difficulty] ?? DIFFICULTY_MAP.beginner;
  const status = STATUS_MAP[material.status] ?? STATUS_MAP['not-started'];

  const isExternalLink = material.type === 'article' && material.url;
  // 安全校验：只允许 http/https 协议进入 href。
  // 不安全 URL（如 javascript:）绝不能写入 href ——
  // 即使 onClick 调了 preventDefault，中键/Ctrl+点击/右键"打开链接"可能绕过 onClick 触发 XSS。
  const safeHref = (() => {
    if (!material.url) return null;
    try {
      const parsed = new URL(material.url);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? material.url : null;
    } catch {
      return null;
    }
  })();

  const handleClick = (e: React.MouseEvent) => {
    if (!isExternalLink) return;
    e.preventDefault();
    if (safeHref) {
      window.open(safeHref, '_blank', 'noopener,noreferrer');
    } else {
      console.warn('Blocked unsafe or invalid URL:', material.url);
    }
  };

  return (
    <div
      className="p-3 rounded-md transition-colors hover:bg-[var(--color-surface)]"
      style={{ border: '1px solid var(--color-hairline-soft)' }}
    >
      <div className="flex items-start gap-2">
        <div
          className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0"
          style={{
            backgroundColor: material.type === 'pdf' ? 'var(--card-tint-peach)' : 'var(--card-tint-sky)',
            color: material.type === 'pdf' ? 'var(--color-brand-orange)' : 'var(--color-link-blue)',
          }}
        >
          <FileText size={14} />
        </div>

        <div className="flex-1 min-w-0">
          {isExternalLink ? (
            <a
              href={safeHref || '#'}
              onClick={handleClick}
              className="text-body-sm-medium truncate inline-flex items-center gap-1"
              style={{ color: 'var(--color-ink)' }}
            >
              {material.title}
              <ExternalLink size={11} style={{ color: 'var(--color-steel)' }} />
            </a>
          ) : (
            <Link
              to={`/material/${material.id}`}
              className="text-body-sm-medium truncate block"
              style={{ color: 'var(--color-ink)' }}
            >
              {material.title}
            </Link>
          )}

          <div className="flex items-center gap-1.5 mt-1">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-micro" style={diff.style}>
              {diff.label}
            </span>
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-micro" style={status.style}>
              {status.label}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChapterMaterialsDrawer({ nodeId, onClose }: Props) {
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);

  useEffect(() => {
    // 用户可能直接从教材页进入，未访问过资料库，store materials 为空。
    // 此时必须先从 DB 加载，否则 getMaterialsByNode 永远返回空。
    let cancelled = false;
    const load = async () => {
      if (useMaterialStore.getState().materials.length === 0) {
        await useMaterialStore.getState().fetchMaterials();
      }
      // nodeId 在 await 期间可能已切换，丢弃过期结果
      if (!cancelled) {
        setMaterials(useMaterialStore.getState().getMaterialsByNode(nodeId));
      }
    };
    load();
    return () => { cancelled = true; };
  }, [nodeId]);

  return (
    <div
      className="absolute right-0 top-0 bottom-0 w-96 flex flex-col z-50"
      style={{
        backgroundColor: 'var(--color-canvas)',
        borderLeft: '1px solid var(--color-hairline)',
        boxShadow: 'var(--shadow-xl)',
      }}
    >
      <header
        className="flex items-center justify-between p-3 border-b"
        style={{ borderColor: 'var(--color-hairline)' }}
      >
        <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
          本节资料 {materials.length > 0 && `(${materials.length})`}
        </span>
        <button
          onClick={onClose}
          aria-label="关闭"
          className="p-1 rounded-md transition-colors hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-steel)' }}
        >
          <X size={16} />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {materials.length === 0 ? (
          <div className="flex flex-col items-center mt-8 gap-2">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-gray)' }}
            >
              <BookOpen size={18} style={{ color: 'var(--color-stone)' }} />
            </div>
            <p className="text-caption" style={{ color: 'var(--color-stone)' }}>
              本章暂无关联资料
            </p>
            <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
              可在资料库添加
            </p>
            <Link
              to="/materials"
              onClick={onClose}
              className="mt-2 text-caption-bold"
              style={{ color: 'var(--color-primary)' }}
            >
              前往资料库 →
            </Link>
          </div>
        ) : (
          materials.map(m => <MaterialItem key={m.id} material={m} />)
        )}
      </div>

      <footer
        className="border-t p-3"
        style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
      >
        <Link
          to="/materials"
          onClick={onClose}
          className="flex items-center justify-center gap-1.5 py-1.5 text-caption-bold"
          style={{ color: 'var(--color-steel)' }}
        >
          <BookOpen size={13} />
          在资料库管理
        </Link>
      </footer>
    </div>
  );
}
