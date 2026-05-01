import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, RotateCcw, AlertTriangle, CheckCircle, Clock, Sparkles } from 'lucide-react';
import { useWrongNoteStore } from '../store/useWrongNoteStore';
import { SUBJECTS } from '../data/knowledgeBase';
import { AiSolverPanel } from '../components/AiSolverPanel';
import type { PracticeQuestion, PracticeRecord } from '../types';

export function WrongNotesPage() {
  const navigate = useNavigate();
  const { records, isLoading, fetchRecords, markAsReviewed, markAsMastered } = useWrongNoteStore();
  const [filterSubject, setFilterSubject] = useState('');
  const [aiSolvingId, setAiSolvingId] = useState<string | null>(null);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const filtered = filterSubject ? records.filter(r => r.subject === filterSubject) : records;
  const wrongRecords = filtered.filter(r => !r.isCorrect);
  const rightRecords = filtered.filter(r => r.isCorrect);

  const now = Date.now();
  const dueRecords = wrongRecords.filter(r => !r.nextReviewAt || r.nextReviewAt <= now);

  function recordToQuestion(record: PracticeRecord): PracticeQuestion {
    return {
      id: record.questionId,
      type: 'choice',
      question: `题目 ID: ${record.questionId}`,
      answer: record.correctAnswer,
      explanation: '',
      source: record.source,
      sourceLabel: record.sourceLabel,
      subject: record.subject,
      chapter: record.chapter,
      difficulty: 'medium',
    };
  }

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate(-1)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
          <ChevronLeft size={20} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">错题本</h2>
          <p className="text-xs text-gray-400 mt-0.5">待复习 {dueRecords.length} 题 · 已掌握 {rightRecords.length} 题</p>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button onClick={() => setFilterSubject('')} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${!filterSubject ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}>全部</button>
        {SUBJECTS.map(s => (
          <button key={s.id} onClick={() => setFilterSubject(s.id)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${filterSubject === s.id ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}>{s.name}</button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <p className="text-sm">加载中...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
          <CheckCircle size={48} className="mb-3 opacity-50" />
          <p className="text-sm font-bold">暂无错题</p>
          <p className="text-xs mt-1">继续刷题，错题会自动记录在这里</p>
        </div>
      ) : (
        <div className="space-y-3">
          {wrongRecords.map(record => (
            <div key={record.id} className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={14} className="text-red-500" />
                  <span className="text-xs font-bold text-red-500">做错</span>
                  <span className="text-xs text-gray-400">{record.sourceLabel || record.subject}</span>
                  {record.nextReviewAt && record.nextReviewAt <= now && (
                    <span className="flex items-center gap-1 text-[10px] text-orange-500 font-bold">
                      <Clock size={10} />
                      待复习
                    </span>
                  )}
                </div>
                <div className="flex gap-1">
                  <button onClick={() => setAiSolvingId(aiSolvingId === record.id ? null : record.id)} className="p-1.5 text-gray-400 hover:text-purple-500 hover:bg-purple-50 dark:hover:bg-purple-900/20 rounded-lg transition-all" title="AI 解析">
                    <Sparkles size={14} />
                  </button>
                  <button onClick={() => markAsReviewed(record.id)} className="p-1.5 text-gray-400 hover:text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 rounded-lg transition-all" title="标记已复习">
                    <RotateCcw size={14} />
                  </button>
                  <button onClick={() => markAsMastered(record.id)} className="p-1.5 text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-all" title="标记已掌握">
                    <CheckCircle size={14} />
                  </button>
                </div>
              </div>
              <p className="text-sm text-gray-700 dark:text-gray-300 mb-2">题目 ID: {record.questionId}</p>
              <div className="flex items-center gap-3 text-xs mb-3">
                <span className="text-gray-400">你的答案: <span className="text-red-500 font-bold">{record.userAnswer}</span></span>
                <span className="text-gray-400">正确答案: <span className="text-green-500 font-bold">{record.correctAnswer}</span></span>
                <span className="text-gray-400">做错 {record.reviewedCount + 1} 次</span>
              </div>
              {aiSolvingId === record.id && (() => {
                const q = recordToQuestion(record);
                if (!q) return null;
                return (
                  <div className="mt-2">
                    <AiSolverPanel
                      question={q}
                      userAnswer={record.userAnswer}
                      isCorrect={record.isCorrect}
                      onClose={() => setAiSolvingId(null)}
                    />
                  </div>
                );
              })()}
            </div>
          ))}

          {rightRecords.length > 0 && (
            <>
              <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
                <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-3">已掌握 ({rightRecords.length})</h3>
              </div>
              {rightRecords.map(record => (
                <div key={record.id} className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-4 opacity-60">
                  <div className="flex items-center gap-2 mb-1">
                    <CheckCircle size={14} className="text-green-500" />
                    <span className="text-xs text-gray-400">{record.sourceLabel || record.subject}</span>
                  </div>
                  <p className="text-sm text-gray-500">题目 ID: {record.questionId} · 答案: {record.correctAnswer}</p>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
