/**
 * 大题自评面板 — 交卷后对答案阶段
 * 展示：我的作答 → 参考答案 → 解析（可折叠）→ 评分点 → 自评打分（0 ~ 满分）
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, CheckCircle2, BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/utils/cn';
import { renderMathHtml } from '@/utils/mathHtml';
import type { PracticeQuestion } from '@/types';

interface SelfGradingPanelProps {
  question: PracticeQuestion;
  questionNo: number;
  maxScore: number;
  userAnswer: string;
  selfScore?: number;
  index: number;
  total: number;
  onGrade: (score: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onFinish: () => void;
  onAskTutor?: (question: PracticeQuestion, userAnswer: string) => void;
}

function GradeButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'px-3 py-1.5 rounded-lg text-xs font-bold border transition-all',
        active
          ? 'border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
          : 'border-gray-200 text-gray-500 hover:border-primary-300 dark:border-gray-700',
      )}
    >
      {label}
    </button>
  );
}

export function SelfGradingPanel({
  question, questionNo, maxScore, userAnswer, selfScore, index, total,
  onGrade, onPrev, onNext, onFinish, onAskTutor,
}: SelfGradingPanelProps) {
  const [showExplanation, setShowExplanation] = useState(false);
  const graded = selfScore !== undefined;
  const isLast = index === total - 1;

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
      {/* 头部 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 text-[10px] font-bold">
            第 {questionNo} 题 · 满分 {maxScore}
          </span>
          <span className="text-[10px] text-gray-400">自评进度 {index + 1}/{total}</span>
        </div>
        {graded && (
          <span className={cn(
            'px-2 py-0.5 rounded-md text-[10px] font-bold',
            (selfScore ?? 0) / maxScore >= 0.6
              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
              : 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400',
          )}>
            自评 {selfScore}/{maxScore}
          </span>
        )}
      </div>

      {/* 题干（折叠摘要 + 展开） */}
      <details className="group">
        <summary className="cursor-pointer text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 select-none">
          展开题目原文（第 {questionNo} 题）
        </summary>
        <div
          className="mt-3 text-sm leading-relaxed"
          style={{ color: 'var(--color-ink, #111)' }}
          dangerouslySetInnerHTML={{ __html: renderMathHtml(question.question) }}
        />
        {question.relatedImages && question.relatedImages.length > 0 && (
          <div className="mt-2 space-y-2">
            {question.relatedImages.map((src, i) => (
              <img key={i} src={src} alt={`题目配图 ${i + 1}`} className="max-w-full rounded-lg border border-gray-100 dark:border-gray-800" />
            ))}
          </div>
        )}
      </details>

      {/* 我的作答 */}
      <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">我的作答</p>
        <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: userAnswer ? 'var(--color-ink, #111)' : 'var(--color-steel)' }}>
          {userAnswer || '（未作答）'}
        </p>
      </div>

      {/* 参考答案 */}
      <div className="p-4 rounded-xl bg-green-50/70 dark:bg-green-900/15 border border-green-100 dark:border-green-900/40">
        <div className="flex items-center gap-1.5 mb-2">
          <BookOpen size={12} className="text-green-600 dark:text-green-400" />
          <p className="text-[10px] font-bold text-green-700 dark:text-green-400 uppercase tracking-widest">参考答案</p>
        </div>
        <div
          className="text-sm leading-relaxed text-green-900 dark:text-green-200"
          dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer || '（数据缺失）') }}
        />
      </div>

      {/* 解析（默认折叠，减少干扰） */}
      {question.explanation && (
        <div>
          <button
            onClick={() => setShowExplanation(v => !v)}
            className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            {showExplanation ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {showExplanation ? '收起详细解析' : '展开详细解析'}
          </button>
          {showExplanation && (
            <div
              className="mt-2 p-4 rounded-xl bg-blue-50/60 dark:bg-blue-900/15 text-sm leading-relaxed text-blue-900 dark:text-blue-200"
              dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
            />
          )}
        </div>
      )}

      {/* 评分点提示 */}
      {question.scoringPoints && question.scoringPoints.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-900/15 border border-amber-100 dark:border-amber-900/40">
          <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-widest mb-1.5">评分点参考</p>
          <ul className="space-y-0.5">
            {question.scoringPoints.map((sp, i) => (
              <li key={i} className="text-xs text-amber-800 dark:text-amber-300">{sp.point}（{sp.score} 分）</li>
            ))}
          </ul>
        </div>
      )}

      {/* 自评打分 */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className="text-xs font-bold text-gray-500">对照参考答案，给自己打分（≥ 60% 记为掌握）</p>
          {onAskTutor && (
            <button
              onClick={() => onAskTutor(question, userAnswer)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0"
              style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
            >
              💬 问扣分点 / 怎么改
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="range"
            min={0}
            max={maxScore}
            step={1}
            value={selfScore ?? 0}
            onChange={(e) => onGrade(Number(e.target.value))}
            className="flex-1 min-w-[180px] accent-primary-500"
          />
          <span className="text-sm font-black w-16 text-center" style={{ color: 'var(--color-ink, #111)' }}>
            {selfScore ?? 0}<span className="text-xs text-gray-400">/{maxScore}</span>
          </span>
          <GradeButton label="0 分" active={selfScore === 0} onClick={() => onGrade(0)} />
          <GradeButton label="满分" active={selfScore === maxScore} onClick={() => onGrade(maxScore)} />
        </div>
      </div>

      {/* 导航 */}
      <div className="flex items-center justify-between pt-1">
        <button
          onClick={onPrev}
          disabled={index === 0}
          className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors"
        >
          <ChevronLeft size={14} /> 上一题
        </button>
        {isLast ? (
          <button
            onClick={onFinish}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-lg hover:from-green-600 hover:to-emerald-600 transition-all"
          >
            <CheckCircle2 size={14} /> 完成自评
          </button>
        ) : (
          <button
            onClick={onNext}
            className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            下一题 <ChevronRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
