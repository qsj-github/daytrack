import { List, CheckCircle2 } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ChapterListProps {
  chapters: string[];
  completedChapters: string[];
  completedCount: number;
  totalChapters: number;
  currentRound: string;
  getQuestionCount: (ch: string) => number;
  onStartRound2: () => void;
  onStartChapter: (chapter: string) => void;
}

/** 章节短名：去掉"第X章"前缀和"- X 节"后缀 */
function shortChapterName(ch: string): string {
  let name = ch.replace(/^第[一二三四五六七八九十\d]+章\s*/, '');
  name = name.split(' - ')[0]?.trim() ?? '';
  return name || ch;
}

export function ChapterList({
  chapters,
  completedChapters,
  completedCount,
  totalChapters,
  currentRound,
  getQuestionCount,
  onStartRound2,
  onStartChapter,
}: ChapterListProps) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm h-full flex flex-col">
      <div className="flex justify-between items-center px-4 pt-4 pb-2">
        <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
          <List size={14} className="text-gray-400" />
          章节目录
          <span className="text-xs font-normal text-gray-400">
            {completedCount}/{totalChapters}
          </span>
        </h3>
        {completedCount === totalChapters &&
          totalChapters > 0 &&
          currentRound === 'round1' && (
            <button
              onClick={onStartRound2}
              className="px-2 py-1 rounded text-[11px] font-bold transition-colors bg-primary-50 text-primary-600 hover:bg-primary-100"
            >
              🎯 开启二轮
            </button>
          )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
        {chapters.map((ch, idx) => {
          const completed = completedChapters.includes(ch);
          const questionCount = getQuestionCount(ch);
          return (
            <button
              key={ch}
              title={ch}
              onClick={() => onStartChapter(ch)}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-all text-left group',
                completed
                  ? 'border-green-200 bg-green-50/30 dark:border-green-800/40 dark:bg-green-900/10'
                  : 'border-transparent hover:border-primary-200 hover:bg-primary-50/30 dark:hover:bg-gray-800'
              )}
            >
              <div
                className={cn(
                  'w-5 h-5 rounded flex items-center justify-center shrink-0 text-[10px] font-bold transition-colors',
                  completed
                    ? 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                    : 'bg-gray-100 text-gray-500 group-hover:bg-primary-100 group-hover:text-primary-600 dark:bg-gray-800'
                )}
              >
                {completed ? <CheckCircle2 size={12} /> : idx + 1}
              </div>
              <div className="flex-1 min-w-0">
                <span
                  className={cn(
                    'text-xs truncate block',
                    completed
                      ? 'text-gray-500 dark:text-gray-400'
                      : 'text-gray-800 dark:text-gray-200 font-medium group-hover:text-primary-700 dark:group-hover:text-primary-400'
                  )}
                >
                  {shortChapterName(ch)}
                </span>
              </div>
              <span className="text-[10px] text-gray-400 shrink-0">
                {questionCount}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
