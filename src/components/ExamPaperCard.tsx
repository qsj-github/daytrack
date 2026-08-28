import { FileText, ChevronRight, Clock, CheckCircle2 } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ExamPaperCardProps {
  id: string;
  year: number;
  name: string;
  questionCount: number;
  onStart: () => void;
  isCompleted?: boolean;
  bestScore?: number;
}

export function ExamPaperCard({
  year,
  name,
  questionCount,
  onStart,
  isCompleted = false,
  bestScore,
}: ExamPaperCardProps) {
  return (
    <div
      className={cn(
        'group relative flex items-center gap-4 p-4 rounded-xl border transition-all duration-200 cursor-pointer',
        'hover:shadow-card-hover hover:-translate-y-0.5',
        isCompleted
          ? 'border-success-200 bg-success-50/50 dark:border-success-800/40 dark:bg-success-900/10'
          : 'border-gray-200 dark:border-gray-700 hover:border-primary-300 dark:hover:border-primary-600'
      )}
      onClick={onStart}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onStart();
        }
      }}
    >
      {/* Year Badge */}
      <div className={cn(
        'w-14 h-14 rounded-xl flex flex-col items-center justify-center shrink-0',
        'bg-gradient-to-br transition-transform group-hover:scale-105',
        isCompleted
          ? 'from-success-400 to-success-600'
          : 'from-primary-400 to-primary-600'
      )}>
        <span className="text-white text-lg font-bold leading-none">{year}</span>
        <span className="text-white/80 text-[10px] font-medium mt-0.5">年</span>
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
          {name}
        </h3>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            <FileText size={12} />
            {questionCount} 题
          </span>
          {isCompleted && (
            <span className="flex items-center gap-1 text-xs text-success-600 dark:text-success-400">
              <CheckCircle2 size={12} />
              已完成
            </span>
          )}
          {bestScore !== undefined && (
            <span className="flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400">
              <Clock size={12} />
              最高 {bestScore}%
            </span>
          )}
        </div>
      </div>

      {/* Action */}
      <div className="flex items-center gap-1 text-sm font-medium text-primary-600 dark:text-primary-400 opacity-0 group-hover:opacity-100 transition-opacity">
        {isCompleted ? '重新考试' : '进入考试'}
        <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
      </div>
    </div>
  );
}
