import React from 'react';
import { motion } from 'framer-motion';
import { renderMathHtml } from '@/utils/mathHtml';
import { getQuestionById } from '@/data/questions';
import { geneLabel, errorGeneIcon } from '@/utils/errorGeneDisplay';
import { getErrorGeneColor } from '@/utils/masteryColor';
import type { PracticeRecord, MasteryLevel } from '@/types';

// 与 SearchManageView 的掌握度筛选命名保持一致
const MASTERY_LEVELS: Record<MasteryLevel, { label: string; color: string; bg: string; icon: string }> = {
  new: { label: '新题', color: 'var(--color-steel)', bg: 'var(--color-surface)', icon: '☆' },
  mastered: { label: '已掌握', color: 'var(--color-success)', bg: 'var(--color-success-soft)', icon: '✓' },
  learning: { label: '学习中', color: 'var(--color-warning)', bg: 'var(--color-warning-soft)', icon: '◐' },
  struggling: { label: '吃力', color: '#B45309', bg: 'var(--color-warning-soft)', icon: '◑' },
  failing: { label: '薄弱', color: 'var(--color-error)', bg: 'var(--color-error-soft)', icon: '○' },
};

interface WrongRecordCardProps {
  record: PracticeRecord;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onDelete?: () => void;
  masteryLevel?: MasteryLevel;
  errorGenes?: string[];
}

export const WrongRecordCard: React.FC<WrongRecordCardProps> = React.memo(({
  record,
  isExpanded = false,
  onToggleExpand = () => undefined,
  onDelete,
  masteryLevel = 'learning',
  errorGenes = [],
}) => {
  const level = MASTERY_LEVELS[masteryLevel] ?? MASTERY_LEVELS.learning;

  // Get question text from database
  const question = getQuestionById(record.questionId);
  const displayQuestion = question?.question || record.questionId;

  // Format date
  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return '今天';
    if (diffDays === 1) return '昨天';
    if (diffDays < 7) return `${diffDays}天前`;
    return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  };

  return (
    <div
      className="relative overflow-hidden"
      style={{
        border: `2px solid ${isExpanded ? 'var(--color-primary)' : 'var(--color-hairline)'}`,
        borderRadius: 2,
        background: 'var(--color-canvas)',
      }}
    >
      {/* Main Content */}
      <div className="p-4">
        {/* Top: Mastery badge + Date */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-xs font-medium"
              style={{ color: level.color, background: level.bg, border: `1px solid ${level.color}` }}
            >
              {level.icon} {level.label}
            </span>
            {errorGenes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {errorGenes.map((gene, idx) => {
                  const Icon = errorGeneIcon(gene);
                  return (
                    <span
                      key={`${gene}-${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium"
                      style={{
                        color: getErrorGeneColor(gene),
                        background: 'var(--color-surface)',
                        border: `1px solid ${getErrorGeneColor(gene)}`,
                        borderRadius: 4,
                      }}
                    >
                      <Icon size={12} />
                      {geneLabel(gene)}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
            {formatDate(record.answeredAt)}
          </span>
        </div>

        {/* Question Title */}
        <div
          className="text-sm font-medium leading-relaxed mb-3 cursor-pointer line-clamp-2 transition-colors"
          style={{ color: 'var(--color-ink)' }}
          onClick={onToggleExpand}
          dangerouslySetInnerHTML={{ __html: renderMathHtml(displayQuestion) }}
        />

        {/* Bottom: Stats + Actions */}
        <div className="flex items-center justify-between">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-xs font-medium"
            style={{
              color: record.isCorrect ? 'var(--color-success)' : 'var(--color-error)',
              background: record.isCorrect ? 'var(--color-success-soft)' : 'var(--color-error-soft)',
            }}
          >
            {record.isCorrect ? '✓ 正确' : '✗ 错误'}
          </span>

          <button
            onClick={(e) => { e.stopPropagation(); onToggleExpand(); }}
            className="p-1 rounded-sm transition-colors"
            style={{ color: 'var(--color-muted)' }}
            aria-label={isExpanded ? '收起详情' : '展开详情'}
          >
            <motion.div animate={{ rotate: isExpanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </motion.div>
          </button>
        </div>
      </div>

      {/* Expandable Details */}
      <motion.div
        initial={false}
        animate={{ height: isExpanded ? 'auto' : 0, opacity: isExpanded ? 1 : 0 }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
        className="overflow-hidden"
      >
        <div className="px-4 pb-4" style={{ borderTop: '1px solid var(--color-hairline-soft)' }}>
          {/* Answer Section */}
          <div className="mt-4 mb-4">
            <h4 className="text-xs font-medium mb-2" style={{ color: 'var(--color-muted)' }}>你的答案</h4>
            <div
              className="text-sm p-3 rounded-sm"
              style={{ color: 'var(--color-ink)', background: 'var(--color-surface)' }}
              dangerouslySetInnerHTML={{ __html: renderMathHtml(record.userAnswer || '未记录') }}
            />
          </div>

          {/* Correct Answer */}
          <div className="mb-4">
            <h4 className="text-xs font-medium mb-2" style={{ color: 'var(--color-muted)' }}>正确答案</h4>
            <div
              className="text-sm p-3 rounded-sm"
              style={{ color: 'var(--color-success)', background: 'var(--color-success-soft)' }}
              dangerouslySetInnerHTML={{ __html: renderMathHtml(record.correctAnswer || '未记录') }}
            />
          </div>

          {/* Explanation */}
          {question?.explanation && (
            <div className="mb-4">
              <h4 className="text-xs font-medium mb-2" style={{ color: 'var(--color-muted)' }}>解题思路</h4>
              <div
                className="text-sm p-3 rounded-sm"
                style={{ color: 'var(--color-ink)', background: 'var(--color-surface)' }}
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
              />
            </div>
          )}

          <div className="flex items-center justify-end pt-3" style={{ borderTop: '1px solid var(--color-hairline-soft)' }}>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
              className="px-2 py-1 text-xs rounded-sm transition-colors hover:opacity-80"
              style={{ color: 'var(--color-error)' }}
            >
              删除记录
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
});

WrongRecordCard.displayName = 'WrongRecordCard';

export default WrongRecordCard;
