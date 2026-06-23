import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ShortcutHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS: { key: string; desc: string }[] = [
  { key: '1 / 2 / 3 / 4', desc: '选择 A / B / C / D' },
  { key: 'Enter', desc: '提交多选题答案' },
  { key: '← / →', desc: '上一题 / 下一题' },
  { key: 'Space', desc: '收藏当前题' },
  { key: 'M', desc: '标记当前题' },
  { key: 'E', desc: '切换解析面板（答题后可用）' },
  { key: 'H', desc: '请求提示（未答题时可用，最多 3 级）' },
  { key: 'Shift + ?', desc: '显示本帮助面板' },
];

export function ShortcutHelpModal({ isOpen, onClose }: ShortcutHelpModalProps) {
  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md mx-4 rounded-xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <h3 className="text-body-lg-bold" style={{ color: 'var(--color-ink)' }}>键盘快捷键</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md transition-colors hover:opacity-80"
            style={{ color: 'var(--color-steel)' }}
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-2">
          {SHORTCUTS.map((s) => (
            <div key={s.key} className="flex items-center justify-between">
              <span className="text-body-sm" style={{ color: 'var(--color-ink)' }}>{s.desc}</span>
              <kbd
                className="px-2 py-0.5 rounded text-caption-bold font-mono"
                style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-charcoal)' }}
              >
                {s.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
