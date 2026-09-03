/**
 * 历史成绩面板 — 真题整卷模考记录列表 + 总分趋势
 */
import { useMemo } from 'react';
import { History, TrendingUp, PlayCircle, Trash2, Award } from 'lucide-react';
import { cn } from '@/utils/cn';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { MockExamResult } from '@/types';

interface ExamHistoryPanelProps {
  results: MockExamResult[];
  onResume: (result: MockExamResult) => void;
  onDelete: (id: string) => void;
  onNewExam: () => void;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ExamHistoryPanel({ results, onResume, onDelete, onNewExam }: ExamHistoryPanelProps) {
  const trendData = useMemo(
    () => results
      .filter(r => r.selfGradingComplete)
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .map(r => ({ date: formatDate(r.finishedAt), score: r.totalScore, year: r.year })),
    [results],
  );

  return (
    <div className="space-y-5">
      {/* 趋势图 */}
      {trendData.length >= 2 && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
          <div className="flex items-center gap-1.5 mb-4">
            <TrendingUp size={15} className="text-primary-500" />
            <h3 className="text-sm font-bold" style={{ color: 'var(--color-ink, #111)' }}>总分趋势</h3>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline, #e5e7eb)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--color-steel)' }} />
                <YAxis domain={[0, 150]} tick={{ fontSize: 10, fill: 'var(--color-steel)' }} />
                <Tooltip
                  formatter={(value: number) => [`${value} 分`, '总分']}
                  labelFormatter={(label) => `${label}`}
                  contentStyle={{ fontSize: 12, borderRadius: 8 }}
                />
                <Line type="monotone" dataKey="score" stroke="var(--color-primary, #6366f1)" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 列表 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-1.5">
            <History size={15} className="text-gray-400" />
            <h3 className="text-sm font-bold" style={{ color: 'var(--color-ink, #111)' }}>模考记录（{results.length}）</h3>
          </div>
        </div>

        {results.length === 0 ? (
          <div className="text-center py-10">
            <Award size={40} className="mx-auto mb-3 text-gray-200 dark:text-gray-700" />
            <p className="text-sm text-gray-400 mb-4">还没有整卷模考记录</p>
            <button
              onClick={onNewExam}
              className="px-5 py-2 text-xs font-bold bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
            >
              开始第一次整卷模考
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {results.map(r => (
              <div
                key={r.id}
                className={cn(
                  'flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors',
                  r.selfGradingComplete
                    ? 'border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30'
                    : 'border-amber-200 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-900/10',
                )}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold" style={{ color: 'var(--color-ink, #111)' }}>{r.year} 年 408</span>
                    <span className={cn(
                      'px-1.5 py-0.5 rounded text-[10px] font-bold',
                      r.selfGradingComplete
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
                    )}>
                      {r.selfGradingComplete ? '已完成' : '自评未完成'}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {formatDate(r.finishedAt)} · 客观 {r.objectiveScore} + 主观 {r.subjectiveScore} · 用时 {Math.floor(r.duration / 60000)}min
                  </p>
                </div>
                <span className="text-lg font-black shrink-0" style={{ color: 'var(--color-ink, #111)' }}>
                  {r.totalScore}<span className="text-[10px] text-gray-400 font-bold">/{r.fullScore}</span>
                </span>
                {!r.selfGradingComplete && (
                  <button
                    onClick={() => onResume(r)}
                    className="flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20 rounded-lg hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors shrink-0"
                  >
                    <PlayCircle size={13} /> 继续自评
                  </button>
                )}
                <button
                  onClick={() => onDelete(r.id)}
                  title="删除记录"
                  className="p-1.5 text-gray-300 hover:text-red-500 transition-colors shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
