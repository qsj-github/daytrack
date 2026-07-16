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

const MIN_LENGTH = 5;
const MAX_LENGTH = 500;

export function BugFeedbackModal({ isOpen, onClose }: BugFeedbackModalProps) {
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const trimmedLength = content.trim().length;
  const isValid = trimmedLength >= MIN_LENGTH && trimmedLength <= MAX_LENGTH;
  const isOverLimit = trimmedLength > MAX_LENGTH;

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
        className="w-full max-w-md mx-4 rounded-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--color-canvas)',
          border: '2px solid var(--color-hairline)',
          boxShadow: '6px 6px 0 var(--color-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 - 紫色强调 */}
        <div
          className="flex items-center justify-between p-4"
          style={{
            backgroundColor: 'var(--color-primary)',
            color: '#fff',
            borderBottom: '2px solid var(--color-hairline)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <PixelIcon.Bug size={20} />
            <h3 className="text-base font-bold">反馈问题</h3>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-md transition-colors hover:bg-white/20"
          >
            <X size={18} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="p-5 space-y-3" style={{ backgroundColor: 'var(--color-canvas)' }}>
          <label className="text-body-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
            描述你遇到的问题：
          </label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={MAX_LENGTH + 50}
            rows={6}
            className="w-full px-3 py-2 rounded-md resize-none outline-none"
            placeholder="请详细描述你遇到的问题（5-500字），包括：在哪个页面、做了什么操作、期望的结果..."
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '2px solid var(--color-hairline)',
              color: 'var(--color-ink)',
              boxShadow: 'inset 2px 2px 0 var(--color-hairline-soft)',
            }}
          />
          <div className="flex justify-between items-center">
            <span
              className="inline-block text-caption font-mono px-2 py-0.5 rounded"
              style={{
                backgroundColor: isOverLimit ? 'var(--color-error-soft)' : trimmedLength < MIN_LENGTH ? 'var(--color-warning-soft)' : 'var(--color-success-soft)',
                border: `1px solid ${isOverLimit ? 'var(--color-error)' : trimmedLength < MIN_LENGTH ? 'var(--color-warning)' : 'var(--color-success)'}`,
                color: isOverLimit ? 'var(--color-error)' : trimmedLength < MIN_LENGTH ? '#8A5A1A' : 'var(--color-success)',
              }}
            >
              {isOverLimit ? `超出 ${trimmedLength - MAX_LENGTH} 字` : trimmedLength < MIN_LENGTH ? `至少还需 ${MIN_LENGTH - trimmedLength} 字` : '字数合适'}
            </span>
            <span className="text-caption font-mono" style={{ color: isOverLimit ? 'var(--color-error)' : 'var(--color-stone)' }}>
              {trimmedLength} / {MAX_LENGTH}
            </span>
          </div>
          <div
            className="text-caption p-2 rounded-md flex items-center gap-1.5"
            style={{
              backgroundColor: 'var(--color-warning-soft)',
              border: '1px solid var(--color-warning)',
              color: '#8A5A1A',
            }}
          >
            <span>⚠️</span>
            <span>提交后无法撤回，请确认描述准确</span>
          </div>
        </div>

        {/* 底部按钮 */}
        <div
          className="flex justify-end gap-2.5 p-4"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderTop: '2px solid var(--color-hairline)',
          }}
        >
          <button
            onClick={handleClose}
            className="px-4 py-2 rounded-md text-sm font-semibold transition-all"
            style={{
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
              border: '2px solid var(--color-hairline)',
              boxShadow: '3px 3px 0 var(--color-hairline)',
            }}
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={!isValid || submitting}
            className="px-4 py-2 rounded-md text-sm font-semibold transition-all"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: '#fff',
              border: '2px solid var(--color-hairline)',
              boxShadow: isValid && !submitting ? '3px 3px 0 var(--color-hairline)' : '3px 3px 0 var(--color-hairline-soft)',
              opacity: isValid && !submitting ? 1 : 0.5,
              cursor: isValid && !submitting ? 'pointer' : 'not-allowed',
            }}
          >
            {submitting ? '提交中...' : '提交反馈'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
