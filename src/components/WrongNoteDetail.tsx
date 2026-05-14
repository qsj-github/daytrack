import { Target } from 'lucide-react';
import type { PracticeRecord, PracticeQuestion } from '../types';

const SUBJECT_NAMES: Record<string, string> = {
  'data-structure': '数据结构',
  'data-structure-exam': '数据结构(真题)',
  'operating-system': '操作系统',
  'computer-organization': '计算机组成原理',
  'computer-network': '计算机网络',
};

interface WrongNoteDetailProps {
  record: PracticeRecord;
  question: PracticeQuestion | null;
}

export function WrongNoteDetail({ record, question }: WrongNoteDetailProps) {
  const subjectLabel = SUBJECT_NAMES[record.subject] || record.subject;

  return (
    <div className="space-y-5">
      {/* 题目原文 */}
      {question?.question && (
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">题目</p>
          <p className="text-sm text-gray-900 dark:text-gray-100 font-medium leading-relaxed">
            {question.question}
          </p>
        </div>
      )}

      {/* 选项对比 */}
      {question?.options && question.options.length > 0 && (
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">选项</p>
          <div className="space-y-1">
            {question.options.map((opt, i) => {
              const letter = String.fromCharCode(65 + i);
              const isUserChoice = record.userAnswer === letter;
              const isCorrectChoice = record.correctAnswer === letter;
              return (
                <div key={i} className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm border ${
                  isCorrectChoice
                    ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                    : isUserChoice
                      ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                      : 'bg-gray-50 dark:bg-gray-800/50 border-transparent text-gray-600 dark:text-gray-400'
                }`}>
                  <span className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold flex-shrink-0 ${
                    isCorrectChoice
                      ? 'bg-green-500 text-white'
                      : isUserChoice
                        ? 'bg-red-500 text-white'
                        : 'bg-gray-200 dark:bg-gray-700 text-gray-500'
                  }`}>{letter}</span>
                  <span className="text-xs">{opt.replace(/^[A-Z]\.\s*/, '')}</span>
                  <span className="ml-auto text-[10px] flex-shrink-0">
                    {isCorrectChoice ? '✓ 正确答案' : isUserChoice ? '✗ 你的选择' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 解析 */}
      {question?.explanation && (
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">解析</p>
          <div className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl">
            {question.explanation}
          </div>
        </div>
      )}

      {/* 元信息 */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl">
        <span>来源: {subjectLabel}</span>
        <span>你的答案: <span className="text-red-500 font-bold">{record.userAnswer}</span></span>
        <span>正确答案: <span className="text-green-500 font-bold">{record.correctAnswer}</span></span>
        <span>错了 {record.reviewedCount + 1} 次</span>
      </div>

      {/* 底部操作 */}
      {record.chapter && (
        <a
          href={`/practice?subject=${record.subject}&chapter=${record.chapter}`}
          className="flex items-center justify-center gap-2 w-full py-2.5 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 text-sm font-bold rounded-xl hover:bg-primary-100 dark:hover:bg-primary-900/40 transition-all"
        >
          <Target size={14} />
          去练习本章 · {record.chapter}
        </a>
      )}

      <p className="text-[10px] text-gray-300 dark:text-gray-600 text-center">
        答题时间: {new Date(record.answeredAt).toLocaleString('zh-CN')}
      </p>
    </div>
  );
}
