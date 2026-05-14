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

  const diffStyle = question.difficulty === 'easy'
    ? { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }
    : question.difficulty === 'medium'
      ? { backgroundColor: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' }
      : { backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' };
  const difficultyLabel = question.difficulty === 'easy' ? '简单' : question.difficulty === 'medium' ? '中等' : '困难';
  const typeLabel = TYPE_LABEL[question.type] || '选择题';

  return (
    <div className="card-base !p-6">
      <div className="flex items-center gap-2 mb-4">
        <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={diffStyle}>
          {difficultyLabel}
        </span>
        {question.sourceLabel && (
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{question.sourceLabel}</span>
        )}
        <span className="text-caption ml-auto" style={{ color: 'var(--color-steel)' }}>{typeLabel}</span>
      </div>

      <p className="text-body-md-medium leading-relaxed mb-5" style={{ color: 'var(--color-ink)' }}>
        {question.question}
      </p>

      {question.options && question.options.length > 0 && (
        <div className="space-y-2">
          {question.options.map((opt) => {
            const letter = opt.charAt(0);
            const isMultiSelected = multiSelected.has(letter);
            let borderColor = 'var(--color-hairline)';
            let bgColor = 'transparent';
            let textColor = 'var(--color-ink)';

            if (isAnswered) {
              if (multi) {
                const correctLetters = question.answer.split(',').map(s => s.trim());
                const userLetters = (userAnswer || '').split(',').map(s => s.trim());
                const isInCorrect = correctLetters.includes(letter);
                const isInUser = userLetters.includes(letter);
                if (isInCorrect) {
                  borderColor = 'var(--color-success)';
                  bgColor = 'var(--card-tint-mint)';
                  textColor = 'var(--color-ink)';
                } else if (isInUser && !isInCorrect) {
                  borderColor = 'var(--color-error)';
                  bgColor = 'var(--card-tint-rose)';
                  textColor = 'var(--color-ink)';
                }
              } else {
                if (letter === question.answer) {
                  borderColor = 'var(--color-success)';
                  bgColor = 'var(--card-tint-mint)';
                  textColor = 'var(--color-ink)';
                } else if (letter === userAnswer && !isCorrect) {
                  borderColor = 'var(--color-error)';
                  bgColor = 'var(--card-tint-rose)';
                  textColor = 'var(--color-ink)';
                }
              }
            } else if (multi && isMultiSelected) {
              borderColor = 'var(--color-primary)';
              bgColor = 'var(--card-tint-lavender)';
              textColor = 'var(--color-ink)';
            } else if (!multi && letter === selected) {
              borderColor = 'var(--color-primary)';
              bgColor = 'var(--card-tint-lavender)';
              textColor = 'var(--color-ink)';
            }

            return (
              <button
                key={letter}
                onClick={() => multi ? handleMultiSelect(opt) : handleSingleSelect(opt)}
                className="w-full flex items-center gap-3 p-3 rounded-md border transition-all text-left"
                style={{
                  borderColor,
                  backgroundColor: bgColor,
                  color: textColor,
                  cursor: isAnswered ? 'default' : 'pointer',
                }}
              >
                <span className="w-6 h-6 rounded-sm flex items-center justify-center text-caption-bold shrink-0"
                  style={{
                    backgroundColor: isAnswered
                      ? (multi
                        ? (question.answer.split(',').map(s => s.trim()).includes(letter) ? 'var(--color-success)' : (userAnswer || '').split(',').map(s => s.trim()).includes(letter) ? 'var(--color-error)' : 'var(--color-hairline)')
                        : (letter === question.answer ? 'var(--color-success)' : letter === userAnswer && !isCorrect ? 'var(--color-error)' : 'var(--color-hairline)'))
                      : (multi
                        ? (isMultiSelected ? 'var(--color-primary)' : 'var(--color-hairline)')
                        : (letter === selected ? 'var(--color-primary)' : 'var(--color-hairline)')),
                    color: (isAnswered && ((multi && question.answer.split(',').map(s => s.trim()).includes(letter)) || letter === question.answer)) || (!isAnswered && ((multi && isMultiSelected) || letter === selected)) ? 'var(--color-on-dark)' : 'var(--color-slate)',
                  }}
                >
                  {letter}
                </span>
                <span className="text-body-sm">{opt.substring(2)}</span>
                {isAnswered && (multi
                  ? question.answer.split(',').map(s => s.trim()).includes(letter) && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                  : letter === question.answer && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                )}
                {isAnswered && (multi
                  ? (userAnswer || '').split(',').map(s => s.trim()).includes(letter) && !question.answer.split(',').map(s => s.trim()).includes(letter) && <XCircle size={16} style={{ color: 'var(--color-error)' }} className="ml-auto shrink-0" />
                  : letter === userAnswer && !isCorrect && <XCircle size={16} style={{ color: 'var(--color-error)' }} className="ml-auto shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {multi && !isAnswered && multiSelected.size > 0 && (
        <button
          onClick={handleMultiSubmit}
          className="btn-primary w-full !justify-center mt-3"
        >
          提交选择 ({multiSelected.size} 项)
        </button>
      )}

      {isAnswered && question.explanation && (
        <div className="mt-4 p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)', border: '1px solid var(--card-tint-sky)' }}>
          <p className="text-caption-bold mb-1" style={{ color: 'var(--color-link-blue)' }}>解析</p>
          <p className="text-body-sm leading-relaxed" style={{ color: 'var(--color-ink)' }}>{question.explanation}</p>
        </div>
      )}
    </div>
  );
}
