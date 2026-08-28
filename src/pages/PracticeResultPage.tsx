/**
 * PracticeResultPage — 练习结果回顾页
 * 从 lastSession 快照恢复结果，支持离开后回来查看
 */
import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle, XCircle, RotateCcw, Home,
  Clock, Target, Award, ChevronRight,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { usePracticeStore } from '@/store/usePracticeStore';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';

export const PracticeResultPage: React.FC = () => {
  const navigate = useNavigate();
  const { lastSession, reset } = usePracticeStore();

  const stats = useMemo(() => {
    if (!lastSession) return null;
    const entries = Object.values(lastSession.results);
    const total = entries.length;
    const correct = entries.filter((r) => r.isCorrect).length;
    const wrong = total - correct;
    const rate = total > 0 ? Math.round((correct / total) * 100) : 0;
    const duration = lastSession.examElapsed;
    return { total, correct, wrong, rate, duration };
  }, [lastSession]);

  const subjectName = (id: string | null) =>
    TEXTBOOK_SUBJECTS.find((s) => s.id === id)?.name || id || '未知';

  const modeName = (mode: string | null) => {
    switch (mode) {
      case 'chapter': return '章节练习';
      case 'exam': return '模拟考试';
      case 'wrong-questions': return '错题重做';
      case 'weak-spot': return '弱项突破';
      default: return '练习';
    }
  };

  if (!lastSession || !stats) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Target size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="text-gray-500 mb-4">暂无练习记录</p>
          <button
            onClick={() => navigate('/practice')}
            className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm font-bold"
          >
            开始练习
          </button>
        </div>
      </div>
    );
  }

  // 快照 results 为轻量条目（无 question 副本），从 questions 数组按 id 关联
  const questionById = new Map(lastSession.questions.map(q => [q.id, q]));
  const entries = Object.entries(lastSession.results).map(([qid, r]) => ({
    qid,
    ...r,
    question: questionById.get(r.questionId || qid),
  }));

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-green-500 to-emerald-500 text-white">
          <Award size={20} />
        </div>
        <div>
          <h1 className="text-xl font-black" style={{ color: 'var(--color-ink, #111)' }}>练习结果</h1>
          <p className="text-xs text-gray-400">
            {modeName(lastSession.mode)} · {subjectName(lastSession.subject)}
            {lastSession.chapter ? ` · ${lastSession.chapter}` : ''}
          </p>
        </div>
      </div>

      {/* 成绩概览 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 text-center">
        <div className="text-5xl font-black mb-1" style={{ color: 'var(--color-ink, #111)' }}>
          {stats.rate}<span className="text-lg text-gray-400">%</span>
        </div>
        <p className="text-sm text-gray-500">
          答对 {stats.correct}/{stats.total} 题 · 错误 {stats.wrong} 题
        </p>
        {stats.duration > 0 && (
          <p className="text-xs text-gray-400 mt-1 flex items-center justify-center gap-1">
            <Clock size={12} />
            用时 {Math.floor(stats.duration / 60)}分{stats.duration % 60}秒
          </p>
        )}
      </div>

      {/* 逐题列表 */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5">
        <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>答题详情</h3>
        <div className="space-y-1.5">
          {entries.filter(e => e.question).map((e, idx) => {
            const { question } = e;
            if (!question) return null;
            return (
            <div
              key={question.id}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
            >
              {e.isCorrect ? (
                <CheckCircle size={16} className="text-green-500 shrink-0" />
              ) : (
                <XCircle size={16} className="text-red-500 shrink-0" />
              )}
              <span className="text-xs font-bold text-gray-400 w-6 shrink-0">{idx + 1}</span>
              <span className="text-xs text-gray-600 dark:text-gray-400 flex-1 truncate">
                {question.question.length > 60
                  ? question.question.slice(0, 60) + '...'
                  : question.question}
              </span>
              <span className={cn(
                'text-xs font-medium shrink-0',
                e.isCorrect ? 'text-green-600' : 'text-red-600',
              )}>
                {e.userAnswer || '(未作答)'}
              </span>
              <ChevronRight size={14} className="text-gray-300 shrink-0" />
            </div>
            );
          })}
        </div>
      </div>

      {/* 操作 */}
      <div className="flex gap-3">
        {lastSession.mode === 'weak-spot' && (
          <button
            onClick={() => navigate('/breakthrough')}
            className="flex-1 py-2.5 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 transition-colors flex items-center justify-center gap-1.5"
          >
            <Target size={14} /> 返回专项突破
          </button>
        )}
        <button
          onClick={() => {
            reset();
            navigate('/practice');
          }}
          className={cn(
            'py-2.5 text-sm font-medium border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5',
            lastSession.mode === 'weak-spot' ? 'flex-1' : 'flex-1',
          )}
          style={{ color: 'var(--color-ink, #111)' }}
        >
          <RotateCcw size={14} /> 再练一次
        </button>
        <button
          onClick={() => navigate('/home')}
          className={cn(
            'py-2.5 text-sm font-bold rounded-xl hover:bg-primary-600 transition-colors flex items-center justify-center gap-1.5',
            lastSession.mode === 'weak-spot'
              ? 'flex-1 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
              : 'flex-1 bg-primary-500 text-white',
          )}
        >
          <Home size={14} /> 返回首页
        </button>
      </div>
    </div>
  );
};
