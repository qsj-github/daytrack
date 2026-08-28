import type { ScoredSubQuestion } from '@/types';
import { cn } from '@/utils/cn';

interface ScoreDisplayProps {
  score: number;
  maxScore: number;
  subScores?: ScoredSubQuestion[];
}

export function ScoreDisplay({ score, maxScore, subScores }: ScoreDisplayProps) {
  const rate = maxScore > 0 ? score / maxScore : 0;
  const passed = rate >= 0.6;
  const hasSubs = subScores && subScores.length > 1;

  return (
    <div className="mt-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between">
        <div className="flex items-baseline gap-2">
          <span className={cn('text-2xl font-bold', passed ? 'text-green-600' : 'text-red-600')}>
            {score}
          </span>
          <span className="text-sm text-gray-500">/ {maxScore}</span>
        </div>
        <span className={cn('text-sm', passed ? 'text-green-600' : 'text-red-600')}>
          {Math.round(rate * 100)}%
        </span>
      </div>

      {hasSubs && (
        <div className="mt-3 space-y-1.5 border-t pt-3">
          {subScores?.map(sub => {
            const subRate = sub.maxScore > 0 ? sub.score / sub.maxScore : 0;
            const subPassed = subRate >= 0.6;
            return (
              <div key={sub.subId} className="flex items-baseline justify-between text-sm">
                <span className="text-gray-700">{sub.label}</span>
                <span className={cn('font-mono', subPassed ? 'text-green-600' : 'text-red-600')}>
                  {sub.score} / {sub.maxScore}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
