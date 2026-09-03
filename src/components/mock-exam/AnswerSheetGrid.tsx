/**
 * 答题卡 — 真题整卷模考用
 * 分区：单选题（1-40）/ 综合应用题（41-47）
 * 状态：当前题（主色）/ 已答（绿）/ 标记回看（琥珀描边）/ 未答（灰）
 */
import { Flag } from 'lucide-react';
import { cn } from '@/utils/cn';
import { getQuestionNo } from '@/data/questions/examPaperMeta';
import { isChoiceLike } from '@/utils/answerCheck';
import type { PracticeQuestion } from '@/types';

interface AnswerSheetGridProps {
  questions: PracticeQuestion[];
  answers: Record<string, string>;
  flagged: Set<string>;
  currentIndex: number;
  onSelect: (index: number) => void;
}

export function AnswerSheetGrid({ questions, answers, flagged, currentIndex, onSelect }: AnswerSheetGridProps) {
  const choices = questions.filter(q => isChoiceLike(q));
  const essays = questions.filter(q => !isChoiceLike(q));
  const indexOf = new Map(questions.map((q, i) => [q.id, i]));

  const cell = (q: PracticeQuestion) => {
    const i = indexOf.get(q.id) ?? 0;
    const answered = !!answers[q.id];
    const isFlagged = flagged.has(q.id);
    const isCurrent = i === currentIndex;
    return (
      <button
        key={q.id}
        onClick={() => onSelect(i)}
        title={`第 ${getQuestionNo(q.id)} 题${isFlagged ? '（已标记）' : ''}`}
        className={cn(
          'w-7 h-7 rounded-md text-[11px] font-bold transition-all',
          isCurrent
            ? 'bg-primary-500 text-white ring-2 ring-primary-300 scale-110'
            : answered
              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
              : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500',
          isFlagged && !isCurrent && 'ring-2 ring-amber-400',
        )}
      >
        {getQuestionNo(q.id)}
      </button>
    );
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold" style={{ color: 'var(--color-ink, #111)' }}>答题卡</h3>
        <div className="flex items-center gap-3 text-[10px] text-gray-400">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-green-100 dark:bg-green-900/40" />已答</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-gray-100 dark:bg-gray-800" />未答</span>
          <span className="flex items-center gap-1"><Flag size={10} className="text-amber-500" />标记</span>
        </div>
      </div>

      {choices.length > 0 && (
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">单项选择题（每题 2 分）</p>
          <div className="flex flex-wrap gap-1.5">
            {choices.map(cell)}
          </div>
        </div>
      )}

      {essays.length > 0 && (
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">综合应用题</p>
          <div className="flex flex-wrap gap-1.5">
            {essays.map(cell)}
          </div>
        </div>
      )}
    </div>
  );
}
