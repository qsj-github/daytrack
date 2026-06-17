import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { renderMathHtml } from '@/utils/mathHtml';
import { getQuestionById } from '@/data/questions';
import type { PracticeRecord, MasteryLevel } from '@/types';

// Mastery level definitions
const MASTERY_LEVELS: Record<MasteryLevel, { label: string; color: string; bg: string; darkBg: string; icon: string }> = {
  new: { label: '新题', color: 'text-slate-700', bg: 'bg-slate-50', darkBg: 'dark:bg-slate-900/30', icon: '☆' },
  mastered: { label: '已掌握', color: 'text-emerald-700', bg: 'bg-emerald-50', darkBg: 'dark:bg-emerald-900/30', icon: '✓' },
  learning: { label: '学习中', color: 'text-blue-700', bg: 'bg-blue-50', darkBg: 'dark:bg-blue-900/30', icon: '◐' },
  struggling: { label: '挣扎中', color: 'text-amber-700', bg: 'bg-amber-50', darkBg: 'dark:bg-amber-900/30', icon: '◑' },
  failing: { label: '薄弱', color: 'text-orange-700', bg: 'bg-orange-50', darkBg: 'dark:bg-orange-900/30', icon: '○' },
};

interface WrongRecordCardProps {
  record: PracticeRecord;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onDelete?: () => void;
  onRedo?: () => void;
  masteryLevel?: MasteryLevel;
  errorGenes?: string[];
  weaknessPlan?: {
    repairPhase?: string;
    nextAction?: string;
    aiAnalysis?: string;
  };
}

export const WrongRecordCard: React.FC<WrongRecordCardProps> = React.memo(({
  record,
  isExpanded = false,
  onToggleExpand = () => {},
  onDelete,
  onRedo,
  masteryLevel = 'learning',
  errorGenes = [],
  weaknessPlan,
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

  // Get interval text
  const getIntervalText = (days?: number) => {
    if (!days) return '新卡片';
    if (days < 1) return `${Math.round(days * 24)}小时`;
    if (days < 30) return `${Math.round(days)}天`;
    if (days < 365) return `${Math.round(days / 30)}月`;
    return `${Math.round(days / 365)}年`;
  };

  return (
    <div className={`relative overflow-hidden rounded-2xl border transition-colors ${
      isExpanded
        ? 'border-[var(--color-brand)] shadow-sm'
        : 'border-[var(--color-border)] hover:border-[var(--color-brand)]/30'
    }`}>
      {/* Main Content */}
      <div className="p-4">
        {/* Top: Mastery badge + Date */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${level.color} ${level.bg} ${level.darkBg}`}>
              {level.icon} {level.label}
            </span>
            {errorGenes.length > 0 && (
              <span className="text-xs text-[var(--color-muted)]">
                {errorGenes.length}个错因
              </span>
            )}
          </div>
          <span className="text-xs text-[var(--color-muted)]">
            {formatDate(record.answeredAt)}
          </span>
        </div>

        {/* Question Title */}
        <div
          className="text-sm font-medium leading-relaxed mb-3 cursor-pointer text-[var(--color-ink)] hover:text-[var(--color-brand)] transition-colors line-clamp-2"
          onClick={onToggleExpand}
          dangerouslySetInnerHTML={{ __html: renderMathHtml(displayQuestion) }}
        />

        {/* Bottom: Stats + Actions */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
              record.isCorrect
                ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/30'
                : 'text-red-700 bg-red-50 dark:bg-red-900/30'
            }`}>
              {record.isCorrect ? '✓ 正确' : '✗ 错误'}
            </span>
            <span className="text-xs text-[var(--color-muted)]">
              第{record.reviewedCount || 1}次
            </span>
            {record.sm2Interval !== undefined && (
              <span className="text-xs text-[var(--color-muted)]">
                间隔: {getIntervalText(record.sm2Interval)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onRedo && (
              <button
                onClick={(e) => { e.stopPropagation(); onRedo(); }}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-[var(--color-brand-light)] text-[var(--color-brand)] hover:bg-[var(--color-brand)]/20 transition-colors"
              >
                重做
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onToggleExpand(); }}
              className="p-1 rounded-lg hover:bg-[var(--color-surface)] transition-colors text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            >
              <motion.div animate={{ rotate: isExpanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </motion.div>
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Details */}
      <motion.div
        initial={false}
        animate={{ height: isExpanded ? 'auto' : 0, opacity: isExpanded ? 1 : 0 }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
        className="overflow-hidden"
      >
        <div className="px-4 pb-4 border-t border-[var(--color-border)]">
          {/* AI Analysis */}
          {weaknessPlan?.aiAnalysis && (
            <div className="mt-4 mb-4 p-3 bg-gradient-to-r from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20 rounded-xl border border-purple-200 dark:border-purple-800/30">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-sm">🧠</span>
                <span className="text-xs font-medium text-purple-700 dark:text-purple-400">AI 分析</span>
              </div>
              <p className="text-sm text-[var(--color-ink)] leading-relaxed">{weaknessPlan.aiAnalysis}</p>
            </div>
          )}

          {/* Answer Section */}
          <div className="mt-4 mb-4">
            <h4 className="text-xs font-medium text-[var(--color-muted)] mb-2">你的答案</h4>
            <div
              className="text-sm text-[var(--color-ink)] bg-[var(--color-surface)] p-3 rounded-lg"
              dangerouslySetInnerHTML={{ __html: renderMathHtml(record.userAnswer || '未记录') }}
            />
          </div>

          {/* Correct Answer */}
          <div className="mb-4">
            <h4 className="text-xs font-medium text-[var(--color-muted)] mb-2">正确答案</h4>
            <div
              className="text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-lg"
              dangerouslySetInnerHTML={{ __html: renderMathHtml(record.correctAnswer || '未记录') }}
            />
          </div>

          {/* Explanation */}
          {question?.explanation && (
            <div className="mb-4">
              <h4 className="text-xs font-medium text-[var(--color-muted)] mb-2">解题思路</h4>
              <div
                className="text-sm text-[var(--color-ink)] bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg"
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
              />
            </div>
          )}

          {/* Next Action */}
          {weaknessPlan?.nextAction && (
            <div className="mb-4 p-3 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 rounded-xl border border-amber-200 dark:border-amber-800/30">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm">💡</span>
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">下一步建议</span>
              </div>
              <p className="text-sm text-[var(--color-ink)]">{weaknessPlan.nextAction}</p>
            </div>
          )}

          {/* Repair Phase */}
          {weaknessPlan?.repairPhase && (
            <div className="mb-4">
              <h4 className="text-xs font-medium text-[var(--color-muted)] mb-2">修复阶段</h4>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-[var(--color-surface)] text-[var(--color-ink)]">
                {weaknessPlan.repairPhase}
              </span>
            </div>
          )}

          {/* Meta info */}
          <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border)]">
            <div className="flex items-center gap-4 text-xs text-[var(--color-muted)]">
              {record.sm2EfFactor !== undefined && (
                <span>EF: {record.sm2EfFactor.toFixed(2)}</span>
              )}
              {record.sm2Repetitions !== undefined && (
                <span>重复: {record.sm2Repetitions}次</span>
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
              className="px-2 py-1 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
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
