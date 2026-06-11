import { BookOpen, ArrowRight } from 'lucide-react';

interface ContinueLearningBarProps {
  subject: string;
  chapters: string[];
  completedChapters: string[];
  onContinue: (chapter: string) => void;
}

export function ContinueLearningBar({ subject, chapters, completedChapters, onContinue }: ContinueLearningBarProps) {
  // 找到第一个未完成的章节
  const nextChapter = chapters.find((ch) => !completedChapters.includes(ch));
  if (!nextChapter) return null;

  const completedCount = completedChapters.filter((ch) => chapters.includes(ch)).length;
  const progressPercent = chapters.length > 0
    ? Math.round((completedCount / chapters.length) * 100)
    : 0;

  return (
    <div className="card-base !p-4 flex items-center gap-4">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
      >
        <BookOpen size={20} />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
          继续学习 · {subject}
        </p>
        <p className="text-body-sm-medium truncate" style={{ color: 'var(--color-ink)' }}>
          {nextChapter}
        </p>
        <div className="mt-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
          <div className="h-full rounded-full transition-all"
            style={{ width: `${progressPercent}%`, backgroundColor: 'var(--color-link-blue)' }}
          />
        </div>
      </div>

      <button
        onClick={() => onContinue(nextChapter)}
        className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-caption-bold shrink-0 transition-all hover:scale-[1.02]"
        style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-on-dark)' }}
      >
        继续刷题 <ArrowRight size={14} />
      </button>
    </div>
  );
}
