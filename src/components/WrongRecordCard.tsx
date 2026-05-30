import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, CheckCircle, XCircle, RotateCcw } from 'lucide-react';
import type { PracticeRecord } from '../types';
import { ErrorGeneBadge } from './ErrorGeneBadge';
import { useWrongNoteStore } from '../store/useWrongNoteStore';
import { getQuestionById } from '../data/questions';

interface WrongRecordCardProps {
  record: PracticeRecord;
  genes?: { id: string; category: string }[];
  onReview?: (recordId: string) => void;
}

export function WrongRecordCard({ record, genes, onReview }: WrongRecordCardProps) {
  const [expanded, setExpanded] = useState(false);
  const markAsReviewed = useWrongNoteStore((s) => s.markAsReviewed);

  const dueDate = record.nextReviewAt ? new Date(record.nextReviewAt) : null;
  const isDue = dueDate ? dueDate.getTime() <= Date.now() : true;

  const questionText = useMemo(() => {
    const q = getQuestionById(record.questionId);
    return q?.question || `题目 ID: ${record.questionId}`;
  }, [record.questionId]);

  return (
    <div className="card-base" style={{ padding: '14px 16px' }}>
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-0.5">
          <XCircle size={18} style={{ color: 'var(--color-error)' }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-caption-bold" style={{ color: 'var(--color-steel)' }}>
              {record.subject || '未知科目'}
            </span>
            {record.chapter && (
              <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
                · {record.chapter}
              </span>
            )}
            {isDue && (
              <span className="text-micro px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}>
                待复习
              </span>
            )}
          </div>

          <p className="text-body-md font-semibold truncate" style={{ color: 'var(--color-ink)' }}>
            {questionText}
          </p>

          <div className="flex items-center gap-4 mt-2">
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
              你的答案:{' '}
              <span
                style={{ color: 'var(--color-error)', textDecoration: 'line-through', textDecorationColor: 'var(--color-error)', fontWeight: 600 }}
              >
                {record.userAnswer}
              </span>
            </span>
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
              正确答案:{' '}
              <span
                className="px-1 rounded"
                style={{ color: 'var(--color-success)', backgroundColor: 'var(--card-tint-mint)', fontWeight: 600 }}
              >
                {record.correctAnswer}
              </span>
            </span>
          </div>

          {genes && genes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {genes.map((g) => (
                <ErrorGeneBadge key={g.id} category={g.category as any} size="sm" />
              ))}
            </div>
          )}

          {expanded && (
            <div className="mt-3 pt-3 space-y-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
                答题时间: {new Date(record.answeredAt).toLocaleString('zh-CN')}
              </p>
              {record.reviewedCount > 0 && (
                <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
                  已复习 {record.reviewedCount} 次
                </p>
              )}
              {dueDate && (
                <p className="text-caption" style={{ color: isDue ? 'var(--color-error)' : 'var(--color-steel)' }}>
                  {isDue ? '应复习' : '下次复习'}: {dueDate.toLocaleDateString('zh-CN')}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 rounded-md transition-colors"
            style={{ color: 'var(--color-steel)' }}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {onReview && (
            <button
              onClick={() => {
                markAsReviewed(record.id);
                onReview(record.id);
              }}
              className="p-1.5 rounded-md transition-colors"
              style={{ color: 'var(--color-success)' }}
              title="标记已复习"
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
