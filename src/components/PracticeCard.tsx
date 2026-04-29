import { useState } from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import type { PracticeQuestion } from '../types';

interface PracticeCardProps {
  question: PracticeQuestion;
  onAnswer: (questionId: string, answer: string) => void;
  isAnswered?: boolean;
  userAnswer?: string;
}

export function PracticeCard({ question, onAnswer, isAnswered, userAnswer }: PracticeCardProps) {
  const [selected, setSelected] = useState<string>(userAnswer || '');

  const handleSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    setSelected(letter);
    onAnswer(question.id, letter);
  };

  const isCorrect = isAnswered && userAnswer === question.answer;
  const difficultyColor = question.difficulty === 'easy' ? 'text-green-500' : question.difficulty === 'medium' ? 'text-yellow-500' : 'text-red-500';
  const difficultyLabel = question.difficulty === 'easy' ? '简单' : question.difficulty === 'medium' ? '中等' : '困难';

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6">
      <div className="flex items-center gap-3 mb-4">
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 ${difficultyColor}`}>
          {difficultyLabel}
        </span>
        {question.sourceLabel && (
          <span className="text-xs text-gray-400">{question.sourceLabel}</span>
        )}
        <span className="text-xs text-gray-400 ml-auto">
          {question.type === 'choice' ? '选择题' : question.type === 'fill-blank' ? '填空题' : '简答题'}
        </span>
      </div>

      <p className="text-sm font-bold text-gray-900 dark:text-gray-100 leading-relaxed mb-5">
        {question.question}
      </p>

      {question.options && (
        <div className="space-y-2">
          {question.options.map((opt) => {
            const letter = opt.charAt(0);
            let border = 'border-gray-200 dark:border-gray-700';
            let bg = 'bg-gray-50 dark:bg-gray-800';
            let text = 'text-gray-700 dark:text-gray-300';

            if (isAnswered) {
              if (letter === question.answer) {
                border = 'border-green-500';
                bg = 'bg-green-50 dark:bg-green-900/20';
                text = 'text-green-700 dark:text-green-300';
              } else if (letter === userAnswer && !isCorrect) {
                border = 'border-red-500';
                bg = 'bg-red-50 dark:bg-red-900/20';
                text = 'text-red-700 dark:text-red-300';
              }
            } else if (letter === selected) {
              border = 'border-primary-500';
              bg = 'bg-primary-50 dark:bg-primary-900/20';
              text = 'text-primary-700 dark:text-primary-300';
            }

            return (
              <button
                key={letter}
                onClick={() => handleSelect(opt)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl border ${border} ${bg} ${text} transition-all text-left ${!isAnswered ? 'hover:border-primary-300 cursor-pointer' : 'cursor-default'}`}
              >
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${isAnswered && letter === question.answer ? 'bg-green-500 text-white' : isAnswered && letter === userAnswer && !isCorrect ? 'bg-red-500 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400'}`}>
                  {letter}
                </span>
                <span className="text-sm">{opt.substring(2)}</span>
                {isAnswered && letter === question.answer && (
                  <CheckCircle size={16} className="text-green-500 ml-auto shrink-0" />
                )}
                {isAnswered && letter === userAnswer && !isCorrect && (
                  <XCircle size={16} className="text-red-500 ml-auto shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {isAnswered && question.explanation && (
        <div className="mt-4 p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl">
          <p className="text-xs font-bold text-blue-700 dark:text-blue-300 mb-1">解析</p>
          <p className="text-xs text-blue-600 dark:text-blue-400 leading-relaxed">{question.explanation}</p>
        </div>
      )}
    </div>
  );
}
