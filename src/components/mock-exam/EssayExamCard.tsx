/**
 * 大题作答卡 — 真题整卷模考考试阶段
 * 题干走 renderMathHtml（KaTeX/图片/表格），textarea 常驻可改（区别于 PracticeCard 的提交后锁定）
 */
import { Flag } from 'lucide-react';
import { cn } from '@/utils/cn';
import { renderMathHtml } from '@/utils/mathHtml';
import type { PracticeQuestion } from '@/types';

interface EssayExamCardProps {
  question: PracticeQuestion;
  questionNo: number;
  maxScore: number;
  value: string;
  flagged: boolean;
  onChange: (answer: string) => void;
  onToggleFlag: () => void;
}

export function EssayExamCard({ question, questionNo, maxScore, value, flagged, onChange, onToggleFlag }: EssayExamCardProps) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 text-[10px] font-bold">
            第 {questionNo} 题 · {maxScore} 分
          </span>
          <span className="text-[10px] text-gray-400">综合应用题</span>
        </div>
        <button
          onClick={onToggleFlag}
          className={cn(
            'flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors',
            flagged
              ? 'border-amber-400 bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400'
              : 'border-gray-200 text-gray-400 hover:border-amber-300 hover:text-amber-500 dark:border-gray-700',
          )}
        >
          <Flag size={12} />
          {flagged ? '已标记' : '标记回看'}
        </button>
      </div>

      {/* 题干 */}
      <div
        className="text-sm leading-relaxed"
        style={{ color: 'var(--color-ink, #111)' }}
        dangerouslySetInnerHTML={{ __html: renderMathHtml(question.question) }}
      />

      {/* 配图（题干 <img> 之外的补充路径） */}
      {question.relatedImages && question.relatedImages.length > 0 && (
        <div className="space-y-2">
          {question.relatedImages.map((src, i) => (
            <img key={i} src={src} alt={`题目配图 ${i + 1}`} className="max-w-full rounded-lg border border-gray-100 dark:border-gray-800" />
          ))}
        </div>
      )}

      {/* 作答区 */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">作答</label>
          <span className="text-[10px] text-gray-400">{value.length} 字</span>
        </div>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="在此作答（支持多行，公式可用文字描述）…"
          rows={10}
          className="w-full px-4 py-3 rounded-xl text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-primary-400"
          style={{
            backgroundColor: 'var(--color-canvas, #fafafa)',
            border: '1px solid var(--color-hairline, #e5e7eb)',
            color: 'var(--color-ink, #111)',
          }}
        />
      </div>
    </div>
  );
}
