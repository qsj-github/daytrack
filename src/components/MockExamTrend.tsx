import { BarChart3 } from 'lucide-react';

interface MockExamTrendProps {
  mockScores: Array<{ date: number; score: number; total: number; accuracy: number }>;
  latestScore: { date: number; score: number; total: number; accuracy: number } | null;
}

export function MockExamTrend({ mockScores, latestScore }: MockExamTrendProps) {
  if (mockScores.length === 0) return null;

  const maxAccuracy = 100;
  const displayScores = mockScores.slice(-6); // 最近 6 次

  return (
    <div className="card-base !p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <BarChart3 size={16} style={{ color: 'var(--color-link-blue)' }} />
          <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>模拟考成绩趋势</p>
        </div>
        {latestScore && (
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
            最近 {Math.round(latestScore.accuracy * 100)}% · {new Date(latestScore.date).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
          </span>
        )}
      </div>

      {/* 柱状图 */}
      <div className="flex items-end gap-2 h-28">
        {displayScores.map((s, i) => {
          const heightPercent = (s.accuracy * 100 / maxAccuracy) * 100;
          const isLatest = i === displayScores.length - 1;
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1">
              <span className="text-micro tabular-nums" style={{ color: 'var(--color-steel)' }}>
                {Math.round(s.accuracy * 100)}%
              </span>
              <div className="w-full rounded-t-md transition-all"
                style={{
                  height: `${Math.max(heightPercent, 4)}%`,
                  backgroundColor: isLatest ? 'var(--color-primary)' : 'var(--card-tint-lavender)',
                  minHeight: '4px',
                }}
              />
              <span className="text-micro" style={{ color: 'var(--color-steel)' }}>
                {new Date(s.date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
              </span>
            </div>
          );
        })}
      </div>

      {/* 统计摘要 */}
      <div className="flex items-center justify-between mt-4 pt-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
        <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
          共 {mockScores.length} 次模考
        </span>
        <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
          最高 {Math.round(Math.max(...mockScores.map((s) => s.accuracy * 100)))}%
        </span>
      </div>
    </div>
  );
}
