import { BookOpen } from 'lucide-react';
import { cn } from '@/utils/cn';

interface SubjectCardProps {
  id: string;
  name: string;
  completedCount: number;
  totalChapters: number;
  percent: number;
  currentRound: string;
  isSelected: boolean;
  onClick: () => void;
}

export function SubjectCard({
  name,
  completedCount,
  totalChapters,
  percent,
  currentRound,
  isSelected,
  onClick,
}: SubjectCardProps) {
  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        'card-base p-5 cursor-pointer transition-all duration-200 border-2',
        isSelected
          ? 'border-primary-500 shadow-md -translate-y-0.5 bg-white dark:bg-gray-900'
          : 'border-transparent hover:border-primary-200 hover:bg-gray-50 dark:hover:bg-gray-800'
      )}
    >
      <div className="flex items-start justify-between mb-4">
        <div
          className={cn(
            'w-12 h-12 rounded-xl flex items-center justify-center transition-colors',
            isSelected
              ? 'bg-primary-100 text-primary-600'
              : 'bg-gray-100 text-gray-400'
          )}
        >
          <BookOpen size={24} />
        </div>
        <span
          className={cn(
            'text-xs px-2 py-0.5 rounded-full font-bold',
            currentRound === 'round2'
              ? 'bg-primary-50 text-primary-600'
              : 'bg-gray-100 text-gray-500'
          )}
        >
          {currentRound === 'round2' ? '二轮' : '一轮'}
        </span>
      </div>

      <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base mb-1">
        {name}
      </h3>
      <p className="text-xs text-gray-500 mb-4">
        {completedCount} / {totalChapters} 章节已完成
      </p>

      <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 mb-1.5">
        <div
          className="bg-primary-500 h-1.5 rounded-full transition-all duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="text-right text-[10px] text-gray-400 font-bold">
        {percent}%
      </div>
    </div>
  );
}
