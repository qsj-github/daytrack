import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

interface ExamSubmitConfirmModalProps {
  isOpen: boolean;
  answeredCount: number;
  totalCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ExamSubmitConfirmModal({
  isOpen,
  answeredCount,
  totalCount,
  onConfirm,
  onCancel,
}: ExamSubmitConfirmModalProps) {
  if (!isOpen) return null;

  const unansweredCount = totalCount - answeredCount;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm mx-4 rounded-xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-rose)' }}>
              <AlertTriangle size={20} style={{ color: 'var(--color-error)' }} />
            </div>
            <h3 className="text-body-lg-bold" style={{ color: 'var(--color-ink)' }}>
              确认交卷
            </h3>
          </div>

          <div className="rounded-lg p-4 mb-6" style={{ backgroundColor: 'var(--color-surface)' }}>
            <div className="space-y-2 text-caption" style={{ color: 'var(--color-ink)' }}>
              <div className="flex items-center justify-between">
                <span>已答题数</span>
                <span className="font-bold" style={{ color: 'var(--color-success)' }}>{answeredCount} 题</span>
              </div>
              {unansweredCount > 0 && (
                <div className="flex items-center justify-between">
                  <span>未答题数</span>
                  <span className="font-bold" style={{ color: 'var(--color-error)' }}>{unansweredCount} 题</span>
                </div>
              )}
            </div>
            {unansweredCount > 0 && (
              <p className="text-caption mt-3 pt-3" style={{ color: 'var(--color-error)', borderTop: '1px solid var(--color-hairline)' }}>
                未作答题目将记为 0 分，确定要交卷吗？
              </p>
            )}
            {unansweredCount === 0 && (
              <p className="text-caption mt-3 pt-3" style={{ color: 'var(--color-success)', borderTop: '1px solid var(--color-hairline)' }}>
                已完成所有题目，确定交卷？
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-md text-caption-bold transition-all hover:opacity-80"
              style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)' }}
            >
              继续答题
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 py-2.5 rounded-md text-caption-bold text-white transition-all hover:opacity-90"
              style={{ backgroundColor: 'var(--color-error)' }}
            >
              确认交卷
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
