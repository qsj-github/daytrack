import { BarChart3, ChevronRight } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ExamPaperCardProps {
  id: string;
  year: number;
  name: string;
  questionCount: number;
  onStart: () => void;
}

export function ExamPaperCard({
  year,
  name,
  questionCount,
  onStart,
}: ExamPaperCardProps) {
  return (
    <div
      className={cn(
        'card-base p-5 cursor-pointer transition-all duration-200',
        'hover:shadow-md hover:-translate-y-0.5',
        'border border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-600'
      )}
      onClick={onStart}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
          <BarChart3 size={20} />
        </div>
        <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
          {year}
        </span>
      </div>

      <h3 className="font-bold text-gray-900 dark:text-gray-100 text-sm mb-1 line-clamp-2">
        {name}
      </h3>
      <p className="text-xs text-gray-500 mb-4">{questionCount} 道题</p>

      <div className="flex items-center justify-between">
        <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
          开始练习
        </span>
        <ChevronRight
          size={14}
          className="text-amber-400 group-hover:translate-x-0.5 transition-transform"
        />
      </div>
    </div>
  );
}
