import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, CheckCircle, XCircle, RotateCcw, Eye, EyeOff, Flame, Redo2 } from 'lucide-react';
import type { PracticeRecord, MasteryLevel } from '../types';
import { ErrorGeneBadge } from './ErrorGeneBadge';
import { useWrongNoteStore } from '../store/useWrongNoteStore';
import { getQuestionById } from '../data/questions';

interface WrongRecordCardProps {
  record: PracticeRecord;
  genes?: { id: string; category: string }[];
  onReview?: (recordId: string) => void;
  onRedo?: (questionId: string) => void;
}

const MASTERY_CONFIG: Record<MasteryLevel, { label: string; color: string; bg: string }> = {
  new:        { label: '新题',   color: 'var(--color-steel)',        bg: 'var(--color-surface)' },
  failing:    { label: '纠错中', color: 'var(--color-error, #ef4444)',  bg: 'var(--card-tint-rose)' },
  struggling: { label: '挣扎中', color: 'var(--color-warning, #f59e0b)', bg: 'var(--card-tint-yellow)' },
  learning:   { label: '学习中', color: 'var(--color-primary, #8b5cf6)', bg: 'var(--card-tint-lavender)' },
  mastered:   { label: '已掌握', color: 'var(--color-success, #10b981)', bg: 'var(--card-tint-mint)' },
};

export function WrongRecordCard({ record, genes, onReview, onRedo }: WrongRecordCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const markAsReviewed = useWrongNoteStore((s) => s.markAsReviewed);

  const dueDate = record.nextReviewAt ? new Date(record.nextReviewAt) : null;
  const isDue = dueDate ? dueDate.getTime() <= Date.now() : true;

  const questionText = useMemo(() => {
    const q = getQuestionById(record.questionId);
    return q?.question || `题目 ID: ${record.questionId}`;
  }, [record.questionId]);

  const mastery = record.masteryLevel || 'new';
  const masteryCfg = MASTERY_CONFIG[mastery];
  const isStubborn = record.isStubborn;

  return (
    <div className="card-base" style={{ padding: '14px 16px' }}>
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-0.5">
          <XCircle size={18} style={{ color: 'var(--color-error)' }} />
        </div>
        <div className="flex-1 min-w-0">
          {/* Header: subject + badges */}
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="text-caption-bold" style={{ color: 'var(--color-steel)' }}>
              {record.subject || '未知科目'}
            </span>
            {record.chapter && (
              <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
                · {record.chapter}
              </span>
            )}
            {/* Mastery badge */}
            <span
              className="text-micro px-1.5 py-0.5 rounded-full font-medium"
              style={{ backgroundColor: masteryCfg.bg, color: masteryCfg.color }}
            >
              {masteryCfg.label}
            </span>
            {/* Stubborn badge */}
            {isStubborn && (
              <span
                className="text-micro px-1.5 py-0.5 rounded-full font-medium inline-flex items-center gap-0.5"
                style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error, #ef4444)' }}
              >
                <Flame size={10} /> 顽固错题
              </span>
            )}
            {isDue && (
              <span className="text-micro px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}>
                待复习
              </span>
            )}
          </div>

          {/* Question text */}
          <p className="text-body-md font-semibold truncate" style={{ color: 'var(--color-ink)' }}>
            {questionText}
          </p>

          {/* User answer + hidden correct answer */}
          <div className="flex items-center gap-4 mt-2">
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
              你的答案:{' '}
              <span
                style={{ color: 'var(--color-error)', textDecoration: 'line-through', textDecorationColor: 'var(--color-error)', fontWeight: 600 }}
              >
                {record.userAnswer}
              </span>
            </span>
            <span className="text-caption flex items-center gap-1" style={{ color: 'var(--color-steel)' }}>
              正确答案:{' '}
              {showAnswer ? (
                <span
                  className="px-1 rounded"
                  style={{ color: 'var(--color-success)', backgroundColor: 'var(--card-tint-mint)', fontWeight: 600 }}
                >
                  {record.correctAnswer}
                </span>
              ) : (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowAnswer(true); }}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-caption transition-all hover:opacity-80"
                  style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-primary)' }}
                >
                  <Eye size={12} /> 点击查看
                </button>
              )}
              {showAnswer && (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowAnswer(false); }}
                  className="ml-1 p-0.5 rounded transition-colors hover:opacity-70"
                  style={{ color: 'var(--color-steel)' }}
                >
                  <EyeOff size={12} />
                </button>
              )}
            </span>
          </div>

          {/* Error gene tags */}
          {genes && genes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {genes.map((g) => (
                <ErrorGeneBadge key={g.id} category={g.category as any} size="sm" />
              ))}
            </div>
          )}

          {/* Expanded details */}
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

        {/* Right action buttons */}
        <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 rounded-md transition-colors"
            style={{ color: 'var(--color-steel)' }}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {onRedo && (
            <button
              onClick={(e) => { e.stopPropagation(); onRedo(record.questionId); }}
              className="p-1.5 rounded-md transition-colors"
              style={{ color: 'var(--color-primary)' }}
              title="重做此题"
            >
              <Redo2 size={14} />
            </button>
          )}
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
