import { useNavigate } from 'react-router-dom';
import { ArrowRight, Target } from 'lucide-react';

interface PracticeLinkCardProps {
  subject: string;
  chapterTitle: string;
  importance: 'core' | 'important' | 'supplementary';
  suggestedCount: number;
}

const IMPORTANCE_CONFIG = {
  core: {
    label: '核心考点',
    labelColor: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400',
    border: 'border-amber-200 dark:border-amber-800',
    bg: 'from-amber-50 to-orange-50 dark:from-amber-900/10 dark:to-orange-900/10',
  },
  important: {
    label: '重要知识点',
    labelColor: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400',
    border: 'border-blue-200 dark:border-blue-800',
    bg: 'from-blue-50 to-indigo-50 dark:from-blue-900/10 dark:to-indigo-900/10',
  },
  supplementary: {
    label: '补充内容',
    labelColor: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400',
    border: 'border-gray-200 dark:border-gray-700',
    bg: 'from-gray-50 to-gray-100 dark:from-gray-800/30 dark:to-gray-900/30',
  },
};

export function PracticeLinkCard({ subject, chapterTitle, importance, suggestedCount }: PracticeLinkCardProps) {
  const navigate = useNavigate();
  const config = IMPORTANCE_CONFIG[importance];

  return (
    <div className={`mt-6 p-4 bg-gradient-to-r ${config.bg} rounded-2xl border ${config.border}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-white dark:bg-gray-800 rounded-xl flex items-center justify-center shadow-sm">
            <Target size={18} className="text-primary-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">相关练习</p>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${config.labelColor}`}>
                {config.label}
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">共 {suggestedCount} 道推荐练习题</p>
          </div>
        </div>
        <button
          onClick={() => navigate(`/practice?subject=${subject}&chapter=${encodeURIComponent(chapterTitle)}`)}
          className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold rounded-xl transition-all hover:scale-105 shadow-sm"
        >
          开始练习
          <ArrowRight size={12} />
        </button>
      </div>
    </div>
  );
}
