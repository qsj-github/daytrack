import { useState } from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import type { PracticeQuestion } from '../types';

interface PracticeCardProps {
  question: PracticeQuestion;
  onAnswer: (questionId: string, answer: string) => void;
  isAnswered?: boolean;
  userAnswer?: string;
}

function normalizeAnswer(val: string): string {
  return val.trim().toUpperCase();
}

function checkSingleChoice(userAnswer: string, correctAnswer: string): boolean {
  return normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);
}

function checkMultiChoice(userAnswer: string, correctAnswer: string): boolean {
  const user = new Set(userAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  const correct = new Set(correctAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  if (user.size !== correct.size) return false;
  for (const u of user) {
    if (!correct.has(u)) return false;
  }
  return true;
}

function isMultiChoice(q: PracticeQuestion): boolean {
  return q.type === 'multi-choice' || (!!q.answer && q.answer.includes(','));
}

const TYPE_LABEL: Record<string, string> = {
  'single-choice': '单选题',
  'multi-choice': '多选题',
  'choice': '选择题',
  'judgment': '判断题',
  'fill-blank': '填空题',
  'short-answer': '简答题',
  'essay': '论述题',
  'reading-comp': '阅读理解',
  'math-problem': '计算题',
};

export function PracticeCard({ question, onAnswer, isAnswered, userAnswer }: PracticeCardProps) {
  const [selected, setSelected] = useState<string>(userAnswer || '');
  const [multiSelected, setMultiSelected] = useState<Set<string>>(
    new Set(userAnswer ? userAnswer.split(',').map(s => s.trim()) : [])
  );

  const multi = isMultiChoice(question);

  const handleSingleSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    setSelected(letter);
    onAnswer(question.id, letter);
  };

  const handleMultiSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    const next = new Set(multiSelected);
    if (next.has(letter)) {
      next.delete(letter);
    } else {
      next.add(letter);
    }
    setMultiSelected(next);
  };

  const handleMultiSubmit = () => {
    if (isAnswered || multiSelected.size === 0) return;
    const answer = [...multiSelected].sort().join(',');
    onAnswer(question.id, answer);
  };

  const isCorrect = isAnswered && (multi
    ? checkMultiChoice(userAnswer || '', question.answer)
    : checkSingleChoice(userAnswer || '', question.answer)
  );

  const difficultyColor = question.difficulty === 'easy' ? 'text-green-500' : question.difficulty === 'medium' ? 'text-yellow-500' : 'text-red-500';
  const difficultyLabel = question.difficulty === 'easy' ? '简单' : question.difficulty === 'medium' ? '中等' : '困难';
  const typeLabel = TYPE_LABEL[question.type] || '选择题';

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6">
      <div className="flex items-center gap-3 mb-4">
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 ${difficultyColor}`}>
          {difficultyLabel}
        </span>
        {question.sourceLabel && (
          <span className="text-xs text-gray-400">{question.sourceLabel}</span>
        )}
        <span className="text-xs text-gray-400 ml-auto">{typeLabel}</span>
      </div>

      <p className="text-sm font-bold text-gray-900 dark:text-gray-100 leading-relaxed mb-5">
        {question.question}
      </p>

      {question.options && question.options.length > 0 && (
        <div className="space-y-2">
          {question.options.map((opt) => {
            const letter = opt.charAt(0);
            const isMultiSelected = multiSelected.has(letter);
            let border = 'border-gray-200 dark:border-gray-700';
            let bg = 'bg-gray-50 dark:bg-gray-800';
            let text = 'text-gray-700 dark:text-gray-300';

            if (isAnswered) {
              if (multi) {
                const correctLetters = question.answer.split(',').map(s => s.trim());
                const userLetters = (userAnswer || '').split(',').map(s => s.trim());
                const isInCorrect = correctLetters.includes(letter);
                const isInUser = userLetters.includes(letter);
                if (isInCorrect) {
                  border = 'border-green-500';
                  bg = 'bg-green-50 dark:bg-green-900/20';
                  text = 'text-green-700 dark:text-green-300';
                } else if (isInUser && !isInCorrect) {
                  border = 'border-red-500';
                  bg = 'bg-red-50 dark:bg-red-900/20';
                  text = 'text-red-700 dark:text-red-300';
                }
              } else {
                if (letter === question.answer) {
                  border = 'border-green-500';
                  bg = 'bg-green-50 dark:bg-green-900/20';
                  text = 'text-green-700 dark:text-green-300';
                } else if (letter === userAnswer && !isCorrect) {
                  border = 'border-red-500';
                  bg = 'bg-red-50 dark:bg-red-900/20';
                  text = 'text-red-700 dark:text-red-300';
                }
              }
            } else if (multi && isMultiSelected) {
              border = 'border-primary-500';
              bg = 'bg-primary-50 dark:bg-primary-900/20';
              text = 'text-primary-700 dark:text-primary-300';
            } else if (!multi && letter === selected) {
              border = 'border-primary-500';
              bg = 'bg-primary-50 dark:bg-primary-900/20';
              text = 'text-primary-700 dark:text-primary-300';
            }

            return (
              <button
                key={letter}
                onClick={() => multi ? handleMultiSelect(opt) : handleSingleSelect(opt)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl border ${border} ${bg} ${text} transition-all text-left ${!isAnswered ? 'hover:border-primary-300 cursor-pointer' : 'cursor-default'}`}
              >
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                  isAnswered
                    ? (multi
                      ? (question.answer.split(',').map(s => s.trim()).includes(letter)
                        ? 'bg-green-500 text-white'
                        : (userAnswer || '').split(',').map(s => s.trim()).includes(letter)
                          ? 'bg-red-500 text-white'
                          : 'bg-gray-200 dark:bg-gray-700 text-gray-500')
                      : (letter === question.answer
                        ? 'bg-green-500 text-white'
                        : letter === userAnswer && !isCorrect
                          ? 'bg-red-500 text-white'
                          : 'bg-gray-200 dark:bg-gray-700 text-gray-500'))
                    : (multi
                      ? (isMultiSelected ? 'bg-primary-500 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-500')
                      : (letter === selected ? 'bg-primary-500 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-500'))
                }`}>
                  {letter}
                </span>
                <span className="text-sm">{opt.substring(2)}</span>
                {isAnswered && (multi
                  ? question.answer.split(',').map(s => s.trim()).includes(letter) && <CheckCircle size={16} className="text-green-500 ml-auto shrink-0" />
                  : letter === question.answer && <CheckCircle size={16} className="text-green-500 ml-auto shrink-0" />
                )}
                {isAnswered && (multi
                  ? (userAnswer || '').split(',').map(s => s.trim()).includes(letter) && !question.answer.split(',').map(s => s.trim()).includes(letter) && <XCircle size={16} className="text-red-500 ml-auto shrink-0" />
                  : letter === userAnswer && !isCorrect && <XCircle size={16} className="text-red-500 ml-auto shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {multi && !isAnswered && multiSelected.size > 0 && (
        <button
          onClick={handleMultiSubmit}
          className="mt-3 w-full py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all"
        >
          提交选择 ({multiSelected.size} 项)
        </button>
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
