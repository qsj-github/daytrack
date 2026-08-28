import { createPortal } from 'react-dom';
import { Clock, AlertTriangle, FileText } from 'lucide-react';

interface ExamStartModalProps {
  isOpen: boolean;
  examName: string;
  questionCount: number;
  timeLimit: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ExamStartModal({
  isOpen,
  examName,
  questionCount,
  timeLimit,
  onConfirm,
  onCancel,
}: ExamStartModalProps) {
  if (!isOpen) return null;

  const hours = Math.floor(timeLimit / 60);
  const minutes = timeLimit % 60;
  const timeStr =
    hours > 0
      ? minutes > 0
        ? `${hours}小时${minutes}分钟`
        : `${hours}小时`
      : `${minutes}分钟`;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md mx-4 rounded-xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-lavender)' }}>
              <FileText size={20} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div>
              <h3 className="text-body-lg-bold" style={{ color: 'var(--color-ink)' }}>
                模拟考试
              </h3>
              <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
                进入考场前请确认
              </p>
            </div>
          </div>

          <div className="rounded-lg p-4 mb-4" style={{ backgroundColor: 'var(--color-surface)' }}>
            <h4 className="text-body-sm-bold mb-2" style={{ color: 'var(--color-ink)' }}>
              {examName}
            </h4>
            <div className="flex items-center gap-4 text-caption" style={{ color: 'var(--color-steel)' }}>
              <span className="flex items-center gap-1">
                <FileText size={12} /> {questionCount} 道题
              </span>
              <span className="flex items-center gap-1">
                <Clock size={12} /> {timeStr}
              </span>
            </div>
          </div>

          <div className="rounded-lg p-4 mb-6" style={{ backgroundColor: 'var(--card-tint-rose)', border: '1px solid var(--color-error)' }}>
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--color-error)' }} />
              <div className="text-caption" style={{ color: 'var(--color-ink)' }}>
                <p className="font-bold mb-1">考试须知</p>
                <ul className="space-y-1 list-disc list-inside">
                  <li>计时开始后不可暂停，时间到自动交卷</li>
                  <li>答题过程中不提供解析和提示</li>
                  <li>交卷后不可修改答案</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-md text-caption-bold transition-all hover:opacity-80"
              style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)' }}
            >
              返回
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 py-2.5 rounded-md text-caption-bold text-white transition-all hover:opacity-90"
              style={{ backgroundColor: 'var(--color-primary)' }}
            >
              确认开始考试
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
