import { useState, useEffect } from 'react';
import { Flame, Zap, ChevronDown } from 'lucide-react';
import { getStudySummary } from '../services/statsService';

interface HeroSectionProps {
  subject: string;
  subjects: { id: string; name: string }[];
  onSubjectChange: (id: string) => void;
  round: { icon: string; label: string; color: string; bgColor: string };
}

export function HeroSection({ subject, subjects, onSubjectChange, round }: HeroSectionProps) {
  const [todayCount, setTodayCount] = useState(0);
  const [todayAccuracy, setTodayAccuracy] = useState(0);
  const [streak, setStreak] = useState(0);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    loadTodayStats();
  }, [subject]);

  async function loadTodayStats() {
    const summary = await getStudySummary('main', subject);
    setTodayCount(summary.todayCount);
    setTodayAccuracy(summary.todayCount > 0 ? Math.round(summary.todayAccuracy * 100) : 0);
    setStreak(summary.currentStreak);
  }

  const currentSubject = subjects.find((s) => s.id === subject);

  return (
    <div className="card-base !p-5 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center text-lg"
          style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
        >
          <Zap size={22} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-h4" style={{ color: 'var(--color-ink)' }}>智刷 Pro</h1>
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-caption-bold transition-colors"
                style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
              >
                {currentSubject?.name || '选择科目'}
                <ChevronDown size={12} />
              </button>
              {showDropdown && (
                <div className="absolute top-full left-0 mt-1 py-1 rounded-lg shadow-lg z-10 min-w-[120px]"
                  style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-hairline)' }}
                >
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => { onSubjectChange(s.id); setShowDropdown(false); }}
                      className="w-full text-left px-3 py-1.5 text-caption transition-colors hover:opacity-80"
                      style={{ color: s.id === subject ? 'var(--color-primary)' : 'var(--color-ink)' }}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold"
              style={{ backgroundColor: round.bgColor, color: round.color }}
            >
              {round.icon} {round.label}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-6">
        <div className="text-center">
          <p className="text-h3 tabular-nums" style={{ color: 'var(--color-ink)' }}>{todayCount}</p>
          <p className="text-micro" style={{ color: 'var(--color-steel)' }}>今日已刷</p>
        </div>
        <div className="w-px h-8" style={{ backgroundColor: 'var(--color-hairline)' }} />
        <div className="text-center">
          <p className="text-h3 tabular-nums" style={{ color: todayAccuracy >= 80 ? 'var(--color-success)' : 'var(--color-ink)' }}>
            {todayAccuracy}%
          </p>
          <p className="text-micro" style={{ color: 'var(--color-steel)' }}>正确率</p>
        </div>
        <div className="w-px h-8" style={{ backgroundColor: 'var(--color-hairline)' }} />
        <div className="flex items-center gap-1.5">
          <Flame size={18} style={{ color: streak > 0 ? 'var(--color-error)' : 'var(--color-steel)' }} />
          <div className="text-center">
            <p className="text-h3 tabular-nums" style={{ color: 'var(--color-ink)' }}>{streak}</p>
            <p className="text-micro" style={{ color: 'var(--color-steel)' }}>连续打卡</p>
          </div>
        </div>
      </div>
    </div>
  );
}
