/**
 * 真题整卷模考结果页 — 150 分制总分 + 客观/主观分项 + 四科得分（单选近似）+ 逐题明细
 */
import { useState } from 'react';
import { Award, Clock, XCircle, MinusCircle, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/utils/cn';
import { getSubjectAreaBreakdown } from '@/services/mockExamService';
import { SUBJECT_AREA_NAMES } from '@/data/questions/examPaperMeta';
import type { MockExamResult } from '@/types';

interface RealExamResultViewProps {
  result: MockExamResult;
  year: number;
  note?: string;
  onRetry: () => void;
  onBackHome: () => void;
}

export function RealExamResultView({ result, year, note, onRetry, onBackHome }: RealExamResultViewProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const breakdown = getSubjectAreaBreakdown(result);
  const rate = result.fullScore > 0 ? result.totalScore / result.fullScore : 0;
  const essays = result.details.filter(d => d.type === 'essay');
  const wrongChoices = result.details.filter(d => d.type === 'choice' && !d.isCorrect);
  const minutes = Math.floor(result.duration / 60000);

  return (
    <div className="space-y-5">
      {/* 总分卡 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 text-center">
        <Award size={44} className="mx-auto mb-3 text-yellow-500" />
        <div className="text-5xl font-black mb-1" style={{ color: 'var(--color-ink, #111)' }}>
          {result.totalScore}
          <span className="text-lg text-gray-400"> / {result.fullScore}</span>
        </div>
        <p className="text-sm text-gray-500">{year} 年 408 真题 · 得分率 {Math.round(rate * 100)}%</p>
        <div className="flex items-center justify-center gap-6 mt-4">
          <div className="text-center">
            <p className="text-xl font-black text-sky-600 dark:text-sky-400">{result.objectiveScore}</p>
            <p className="text-[10px] text-gray-400 mt-0.5">客观题（自动判）</p>
          </div>
          <div className="w-px h-8 bg-gray-200 dark:bg-gray-700" />
          <div className="text-center">
            <p className="text-xl font-black text-orange-500">{result.subjectiveScore}</p>
            <p className="text-[10px] text-gray-400 mt-0.5">主观题（自评）</p>
          </div>
          <div className="w-px h-8 bg-gray-200 dark:bg-gray-700" />
          <div className="text-center">
            <p className="text-xl font-black flex items-center justify-center gap-1" style={{ color: 'var(--color-ink, #111)' }}>
              <Clock size={14} className="text-gray-400" />{minutes}min
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">用时</p>
          </div>
        </div>
        {!result.selfGradingComplete && (
          <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">大题自评未完成，主观题得分只含已评部分</p>
        )}
        {note && <p className="mt-2 text-[10px] text-gray-400">{note}</p>}
      </div>

      {/* 四科得分 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold" style={{ color: 'var(--color-ink, #111)' }}>四科得分</h3>
          <span className="text-[10px] text-gray-400">单选题科目为近似归属，大题精确</span>
        </div>
        <div className="space-y-3">
          {breakdown.map(({ area, score, maxScore }) => {
            const pct = maxScore > 0 ? score / maxScore : 0;
            return (
              <div key={area} className="flex items-center gap-3">
                <span className="text-xs text-gray-500 w-16 shrink-0">{SUBJECT_AREA_NAMES[area]}</span>
                <div className="flex-1 h-2.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full transition-all', pct >= 0.7 ? 'bg-green-500' : pct >= 0.4 ? 'bg-yellow-500' : 'bg-red-500')}
                    style={{ width: `${pct * 100}%` }}
                  />
                </div>
                <span className="text-xs text-gray-400 w-16 text-right">{score}/{maxScore}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 大题自评明细 */}
      {essays.length > 0 && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
          <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>综合应用题（{essays.length} 题 · {result.subjectiveScore}/{essays.reduce((s, d) => s + d.maxScore, 0)} 分）</h3>
          <div className="space-y-2">
            {essays.map(d => (
              <div key={d.questionId} className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/50">
                <span className="text-xs font-bold text-gray-500">第 {d.questionNo} 题 · {SUBJECT_AREA_NAMES[d.subjectArea]}</span>
                <span className={cn(
                  'text-xs font-black',
                  d.selfScore === undefined ? 'text-gray-300' : d.isCorrect ? 'text-green-600 dark:text-green-400' : 'text-red-500',
                )}>
                  {d.selfScore === undefined ? '未自评' : `${d.selfScore}/${d.maxScore}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 客观题对错网格 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>
          单选题（答对 {result.details.filter(d => d.type === 'choice' && d.isCorrect).length}/{result.details.filter(d => d.type === 'choice').length}）
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {result.details.filter(d => d.type === 'choice').map(d => (
            <span
              key={d.questionId}
              title={`第 ${d.questionNo} 题 · ${SUBJECT_AREA_NAMES[d.subjectArea]}`}
              className={cn(
                'w-7 h-7 rounded-md text-[11px] font-bold flex items-center justify-center',
                d.isCorrect
                  ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                  : d.userAnswer
                    ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400'
                    : 'bg-gray-100 text-gray-300 dark:bg-gray-800',
              )}
            >
              {d.questionNo}
            </span>
          ))}
        </div>
      </div>

      {/* 错题速览（可展开对答案） */}
      {wrongChoices.length > 0 && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
          <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>客观题错题（{wrongChoices.length} 题）</h3>
          <div className="space-y-2">
            {wrongChoices.map(d => {
              const isOpen = expanded === d.questionId;
              return (
                <div key={d.questionId} className="border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden">
                  <button
                    onClick={() => setExpanded(isOpen ? null : d.questionId)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                  >
                    {d.userAnswer ? <XCircle size={15} className="text-red-500 shrink-0" /> : <MinusCircle size={15} className="text-gray-300 shrink-0" />}
                    <span className="text-xs font-bold text-gray-400 w-8 shrink-0">No.{d.questionNo}</span>
                    <span className="text-xs text-gray-500 flex-1">{SUBJECT_AREA_NAMES[d.subjectArea]}</span>
                    {isOpen ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 space-y-2 border-t border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-4 text-xs pt-2">
                        <span className="text-gray-400">你的答案：<span className="font-bold text-red-500 ml-1">{d.userAnswer || '未作答'}</span></span>
                        <span className="text-gray-400">正确答案：<span className="font-bold text-green-600 ml-1">{d.correctAnswer}</span></span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 操作 */}
      <div className="flex items-center gap-3">
        <button
          onClick={onRetry}
          className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-bold border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          <RotateCcw size={15} /> 再来一套
        </button>
        <button
          onClick={onBackHome}
          className="flex-1 py-3 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 transition-colors"
        >
          返回
        </button>
      </div>
    </div>
  );
}
