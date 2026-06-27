import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import toast from 'react-hot-toast';
import { PixelIcon } from '@/components/icons/PixelIcon';
import { api } from '@/services/api';

interface BugFeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MIN_LENGTH = 30;
const MAX_LENGTH = 500;

export function BugFeedbackModal({ isOpen, onClose }: BugFeedbackModalProps) {
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const trimmedLength = content.trim().length;
  const isValid = trimmedLength >= MIN_LENGTH && trimmedLength <= MAX_LENGTH;
  const remaining = MAX_LENGTH - content.length;

  const handleSubmit = async () => {
    if (!isValid || submitting) return;
    setSubmitting(true);
    try {
      await api.submitFeedback(content.trim());
      toast.success('反馈已提交，感谢');
      setContent('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '提交失败，请稍后重试';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setContent('');
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md mx-4 rounded-xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 */}
        <div
          className="flex items-center justify-between p-5 border-b"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          <div className="flex items-center gap-2">
            <PixelIcon.Bug size={18} style={{ color: 'var(--color-primary)' }} />
            <h3 className="text-body-lg-bold" style={{ color: 'var(--color-ink)' }}>
              反馈问题
            </h3>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-md transition-colors hover:opacity-80"
            style={{ color: 'var(--color-steel)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="p-5 space-y-3">
          <label className="text-body-sm" style={{ color: 'var(--color-ink)' }}>
            描述你遇到的问题：
          </label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={MAX_LENGTH}
            rows={6}
            className="w-full px-3 py-2 rounded-md resize-none input-field"
            placeholder="请详细描述 bug 的现象、复现步骤（至少 30 字）..."
            style={{ backgroundColor: 'var(--color-surface)' }}
          />
          <div className="flex justify-between items-center text-caption">
            <span style={{ color: trimmedLength < MIN_LENGTH ? 'var(--color-error)' : 'var(--color-steel)' }}>
              {trimmedLength < MIN_LENGTH ? `至少还需 ${MIN_LENGTH - trimmedLength} 字` : `还可输入 ${remaining} 字`}
            </span>
          </div>
          <div
            className="text-caption p-2 rounded-md"
            style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-steel)' }}
          >
            ⚠️ 提交后无法撤回，请确认描述准确
          </div>
        </div>

        {/* 底部按钮 */}
        <div
          className="flex justify-end gap-2 p-4 border-t"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          <button onClick={handleClose} className="btn-secondary">
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={!isValid || submitting}
            className="btn-primary"
            style={{ opacity: isValid && !submitting ? 1 : 0.5 }}
          >
            {submitting ? '提交中...' : '提交反馈'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
