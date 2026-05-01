import { Sparkles } from 'lucide-react';
import type { PracticeQuestion } from '../types';

interface AiSolverButtonProps {
  question: PracticeQuestion;
  userAnswer: string;
  isCorrect: boolean;
  onClick: () => void;
}

export function AiSolverButton({ onClick }: AiSolverButtonProps) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 text-white text-sm font-bold rounded-xl transition-all hover:scale-[1.02] active:scale-95 shadow-md"
    >
      <Sparkles size={14} />
      AI 深度解析
    </button>
  );
}
