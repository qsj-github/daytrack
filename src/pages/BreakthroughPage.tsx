import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookMarked, Target, Clock, BarChart3,
  ChevronDown, Zap, TrendingUp, AlertCircle, Activity,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getAllSubjects, getAvailableChapters, getTextbookQuestions } from '@/data/questions';
import { db } from '@/lib/db';
import { getReviewPriorities } from '@/services/knowledgeGraphService';
import type { PracticeRecord } from '@/types';

/* ─── OperationCard ─── */
const OperationCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  color: string;
  bgColor: string;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, title, subtitle, color, bgColor, disabled = false, onClick }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={cn(
      'group flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-all duration-200',
      disabled
        ? 'opacity-40 cursor-not-allowed border-transparent'
        : 'border-transparent hover:border-gray-200 dark:hover:border-gray-700 hover:shadow-md cursor-pointer',
    )}
    style={{ backgroundColor: bgColor }}
  >
    <div
      className={cn(
        'p-2 rounded-xl transition-transform duration-200',
        !disabled && 'group-hover:scale-110',
      )}
      style={{ backgroundColor: `${color}18`, color }}
    >
      {icon}
    </div>
    <div>
      <p className="text-sm font-bold" style={{ color }}>{title}</p>
      <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>
    </div>
  </button>
);

/* ─── ChapterSelect ─── */
const ChapterSelect: React.FC<{
  chapters: string[];
  value: string;
  subject: string;
  onChange: (v: string) => void;
}> = ({ chapters, value, subject, onChange }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border"
        style={{
          backgroundColor: 'var(--color-canvas, #fafafa)',
          borderColor: 'var(--color-hairline, #e5e7eb)',
          color: 'var(--color-ink, #111)',
        }}
      >
        {value === 'all' ? '全部章节' : value}
        <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          className="absolute z-50 mt-1 w-80 max-h-72 overflow-y-auto rounded-xl shadow-xl border"
          style={{
            backgroundColor: 'var(--color-surface, #fff)',
            borderColor: 'var(--color-hairline, #e5e7eb)',
          }}
        >
          <button
            onClick={() => { onChange('all'); setOpen(false); }}
            className={cn(
              'w-full flex items-center gap-3 px-4 py-2.5 text-left text-xs transition-colors',
              value === 'all'
                ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 font-bold'
                : 'text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800',
            )}
          >
            全部章节
          </button>
          {chapters.map((ch) => (
            <button
              key={ch}
              onClick={() => { onChange(ch); setOpen(false); }}
              className={cn(
                'w-full flex items-center gap-3 px-4 py-2.5 text-left text-xs transition-colors',
                ch === value
                  ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 font-bold'
                  : 'text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800',
              )}
            >
              <span className="flex-1">{ch}</span>
              <span className="text-[10px] text-gray-400">{getTextbookQuestions(subject, ch).length}题</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* ─── BreakthroughPage ─── */
export const BreakthroughPage: React.FC = () => {
  const navigate = useNavigate();
  const store = usePracticeStore();
  const weaknessStore = useWrongNoteStore();
  const progressStore = useStudyProgressStore();

  const [subject, setSubject] = useState('');
  const [chapterId, setChapterId] = useState('all');
  const [wrongCount, setWrongCount] = useState(0);
  const [recentRecords, setRecentRecords] = useState<PracticeRecord[]>([]);
  const [reviewPriorities, setReviewPriorities] = useState<{ chapter: string; subject: string; masteryScore: number; forgettingRate: number }[]>([]);

  const subjects = useMemo(() => getAllSubjects(), []);
  const chapters = useMemo(() => (subject ? getAvailableChapters(subject) : []), [subject]);

  useEffect(() => {
    const all = getAllSubjects();
    if (all.length > 0 && !subject) setSubject(all[0].id);
    progressStore.fetchAll();
  }, []);

  useEffect(() => {
    if (!subject) return;
    const userId = useAuthStore.getState().currentUser?.id || 'main';
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.subject === subject)
      .reverse()
      .sortBy('answeredAt')
      .then((rs) => setRecentRecords(rs.slice(0, 20)));
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subject)
      .count()
      .then(setWrongCount);
    getReviewPriorities(userId, 6).then(setReviewPriorities).catch(() => {});
  }, [subject]);

  const weakSpotCount = useMemo(
    () => weaknessStore.getPlansBySubject(subject).filter((p: { phase: string }) => p.phase !== 'mastered').length,
    [subject, weaknessStore.plans],
  );

  const progress = progressStore.getProgress(subject);
  const mockScores = progress?.mockExamScores || [];
  const bestScore = mockScores.length > 0 ? Math.max(...mockScores.map((s) => s.accuracy * 100)) : null;

  // 近期正确率统计
  const accuracyStats = useMemo(() => {
    if (recentRecords.length === 0) return { total: 0, correct: 0, rate: 0, daily: [] as { date: string; total: number; correct: number }[] };
    const correct = recentRecords.filter((r) => r.isCorrect).length;
    const byDay = new Map<string, { total: number; correct: number }>();
    recentRecords.forEach((r) => {
      const day = new Date(r.answeredAt).toISOString().slice(0, 10);
      const entry = byDay.get(day) || { total: 0, correct: 0 };
      entry.total++;
      if (r.isCorrect) entry.correct++;
      byDay.set(day, entry);
    });
    const daily = Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v }));
    return { total: recentRecords.length, correct, rate: Math.round((correct / recentRecords.length) * 100), daily };
  }, [recentRecords]);

  // 章节正确率（薄弱分析）
  const chapterAccuracy = useMemo(() => {
    if (recentRecords.length === 0) return [] as { name: string; total: number; rate: number }[];
    const map = new Map<string, { total: number; correct: number }>();
    recentRecords.forEach((r) => {
      const key = r.nodeId || r.chapter || '未分类';
      const entry = map.get(key) || { total: 0, correct: 0 };
      entry.total++;
      if (r.isCorrect) entry.correct++;
      map.set(key, entry);
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, total: v.total, rate: Math.round((v.correct / v.total) * 100) }))
      .sort((a, b) => a.rate - b.rate)
      .slice(0, 6);
  }, [recentRecords]);

  const weakPlans = useMemo(
    () => weaknessStore.getPlansBySubject(subject).filter((p: { phase: string }) => p.phase !== 'mastered'),
    [subject, weaknessStore.plans],
  );

  if (!subject) return null;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* ── Header ── */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 text-white">
          <Zap size={20} />
        </div>
        <div>
          <h1 className="text-xl font-black" style={{ color: 'var(--color-ink, #111)' }}>专项突破</h1>
          <p className="text-xs text-gray-400">针对薄弱环节精准训练，高效提升</p>
        </div>
      </div>

      {/* ── Selectors ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          {subjects.map((s) => (
            <button
              key={s.id}
              onClick={() => { setSubject(s.id); setChapterId('all'); }}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
                subject === s.id
                  ? 'bg-primary-500 text-white shadow-sm'
                  : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800',
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
        <ChapterSelect chapters={chapters} value={chapterId} subject={subject} onChange={setChapterId} />
      </div>

      {/* ── Quick Stats ── */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: '错题数', value: wrongCount, icon: <AlertCircle size={14} />, color: 'text-red-500', bg: 'bg-red-50 dark:bg-red-900/20' },
          { label: '薄弱项', value: weakSpotCount, icon: <Zap size={14} />, color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-900/20' },
          { label: '模拟次数', value: mockScores.length, icon: <TrendingUp size={14} />, color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-900/20' },
        ].map((s) => (
          <div key={s.label} className={cn('flex items-center gap-3 p-3 rounded-xl', s.bg)}>
            <div className={s.color}>{s.icon}</div>
            <div>
              <p className="text-lg font-black" style={{ color: 'var(--color-ink, #111)' }}>{s.value}</p>
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Core Training ── */}
      <div>
        <h2 className="text-sm font-bold text-gray-500 mb-3">核心训练</h2>
        <div className="grid grid-cols-2 gap-4">
          <OperationCard
            icon={<BookMarked size={18} />}
            title="错题重做"
            subtitle={wrongCount > 0 ? `${wrongCount} 道错题待巩固` : '暂无错题，继续保持！'}
            color="var(--color-error, #ef4444)"
            bgColor="var(--card-tint-rose, #fff1f2)"
            disabled={wrongCount === 0}
            onClick={() => store.startWrongQuestionPractice(subject)}
          />
          <OperationCard
            icon={<Target size={18} />}
            title="二轮弱项"
            subtitle={weakSpotCount > 0 ? `${weakSpotCount} 个薄弱知识点` : '暂无弱项数据'}
            color="var(--color-primary, #8b5cf6)"
            bgColor="var(--card-tint-lavender, #f5f3ff)"
            disabled={weakSpotCount === 0}
            onClick={() => store.startWeakSpotPractice(subject)}
          />
        </div>
      </div>

      {/* ── Exam & Analysis ── */}
      <div>
        <h2 className="text-sm font-bold text-gray-500 mb-3">考试 & 分析</h2>
        <div className="grid grid-cols-2 gap-4">
          <OperationCard
            icon={<Clock size={18} />}
            title="模拟考试"
            subtitle="全真随机 · 计时评分"
            color="var(--color-charcoal, #333)"
            bgColor="var(--card-tint-yellow, #fefce8)"
            onClick={() => navigate('/mock-exam')}
          />
          <OperationCard
            icon={<BarChart3 size={18} />}
            title="成绩趋势"
            subtitle="查看整体分析"
            color="var(--color-link-blue, #3b82f6)"
            bgColor="var(--card-tint-sky, #f0f9ff)"
            onClick={() => navigate('/stats')}
          />
        </div>
      </div>

      {/* ── 最近正确率 ── */}
      {accuracyStats.total > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 mb-3">近期表现</h2>
          <div
            className="rounded-2xl border p-4 space-y-3"
            style={{ borderColor: 'var(--color-hairline, #e5e7eb)', background: 'var(--color-surface, #fff)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity size={14} className="text-emerald-500" />
                <span className="text-xs text-gray-500">最近 {accuracyStats.total} 题正确率</span>
              </div>
              <span
                className="text-lg font-black"
                style={{ color: accuracyStats.rate >= 70 ? 'var(--color-success, #22c55e)' : accuracyStats.rate >= 50 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)' }}
              >
                {accuracyStats.rate}%
              </span>
            </div>
            {/* Mini 每日正确率柱状图 */}
            {accuracyStats.daily.length > 1 && (
              <div className="flex items-end gap-1 h-16">
                {accuracyStats.daily.map((d) => {
                  const rate = d.total > 0 ? d.correct / d.total : 0;
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-0.5">
                      <div className="w-full flex flex-col items-center" style={{ height: '52px', justifyContent: 'flex-end' }}>
                        <div
                          className="w-full rounded-t-sm transition-all"
                          style={{
                            height: `${Math.max(rate * 48, 4)}px`,
                            background: rate >= 0.7 ? 'var(--color-success, #22c55e)' : rate >= 0.5 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)',
                            opacity: 0.75,
                          }}
                        />
                      </div>
                      <span className="text-[8px] text-gray-400">{d.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 章节薄弱分析 ── */}
      {chapterAccuracy.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 mb-3">章节薄弱分析</h2>
          <div
            className="rounded-2xl border p-4 space-y-2"
            style={{ borderColor: 'var(--color-hairline, #e5e7eb)', background: 'var(--color-surface, #fff)' }}
          >
            {chapterAccuracy.map((ch) => (
              <div key={ch.name} className="flex items-center gap-3">
                <span className="text-[11px] text-gray-500 w-28 truncate shrink-0" title={ch.name}>{ch.name}</span>
                <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${ch.rate}%`,
                      background: ch.rate >= 70 ? 'var(--color-success, #22c55e)' : ch.rate >= 50 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)',
                    }}
                  />
                </div>
                <span
                  className="text-[10px] font-bold w-9 text-right"
                  style={{ color: ch.rate >= 70 ? 'var(--color-success, #22c55e)' : ch.rate >= 50 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)' }}
                >
                  {ch.rate}%
                </span>
                <span className="text-[10px] text-gray-400 w-8 text-right">{ch.total}题</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 模考成绩趋势 ── */}
      {mockScores.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 mb-3">模考成绩趋势</h2>
          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--color-hairline, #e5e7eb)', background: 'var(--color-surface, #fff)' }}
          >
            <div className="flex items-end gap-1 h-20">
              {mockScores.slice(-10).map((s, i) => {
                const pct = Math.round(s.accuracy * 100);
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
                    <span className="text-[9px] font-bold" style={{ color: pct >= 70 ? 'var(--color-success, #22c55e)' : pct >= 50 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)' }}>
                      {pct}
                    </span>
                    <div className="w-full flex items-end" style={{ height: '56px' }}>
                      <div
                        className="w-full rounded-t-sm transition-all"
                        style={{
                          height: `${Math.max(pct * 0.56, 4)}px`,
                          background: pct >= 70 ? 'var(--color-success, #22c55e)' : pct >= 50 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)',
                          opacity: 0.7,
                        }}
                      />
                    </div>
                    <span className="text-[8px] text-gray-400">
                      {new Date(s.date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
                    </span>
                  </div>
                );
              })}
            </div>
            {bestScore !== null && (
              <p className="text-[10px] text-gray-400 mt-2 text-center">最高分 {Math.round(bestScore)}%</p>
            )}
          </div>
        </div>
      )}

      {/* ── 知识图谱复习优先 ── */}
      {reviewPriorities.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 mb-3">知识图谱 · 复习优先</h2>
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{ borderColor: 'var(--color-hairline, #e5e7eb)', background: 'var(--color-surface, #fff)' }}
          >
            {reviewPriorities.map((rp) => (
              <button
                key={`${rp.subject}-${rp.chapter}`}
                onClick={() => navigate(`/knowledge?subject=${rp.subject}`)}
                className="w-full flex items-center gap-3 group"
              >
                <span className="text-[11px] text-gray-500 w-28 truncate shrink-0 text-left group-hover:text-primary-500 transition-colors" title={rp.chapter}>
                  {rp.chapter}
                </span>
                <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${rp.masteryScore}%`,
                      background: rp.masteryScore >= 70 ? 'var(--color-success, #22c55e)' : rp.masteryScore >= 40 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)',
                    }}
                  />
                </div>
                <span
                  className="text-[10px] font-bold w-9 text-right"
                  style={{ color: rp.masteryScore >= 70 ? 'var(--color-success, #22c55e)' : rp.masteryScore >= 40 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)' }}
                >
                  {rp.masteryScore}%
                </span>
                <span className="text-[10px] text-gray-400 shrink-0">
                  遗忘 {Math.round(rp.forgettingRate * 100)}%
                </span>
              </button>
            ))}
            <button
              onClick={() => navigate('/knowledge')}
              className="w-full text-center text-[11px] text-primary-500 hover:text-primary-600 pt-1 transition-colors"
            >
              查看完整知识图谱 →
            </button>
          </div>
        </div>
      )}

      {/* ── Weak Plans ── */}
      {weakPlans.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 mb-3">薄弱知识点</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {weakPlans.slice(0, 6).map((wp) => {
              const masteryPct = wp.mastery || 0;
              return (
              <div
                key={wp.id}
                className="p-3 rounded-xl border transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/50 space-y-2"
                style={{ borderColor: 'var(--color-hairline, #e5e7eb)' }}
              >
                <div className="flex items-center gap-2">
                  <Zap
                    size={14}
                    className={cn(
                      wp.phase === 'detected' ? 'text-red-500'
                        : wp.phase === 'learning' ? 'text-amber-500'
                        : 'text-blue-500',
                    )}
                  />
                  <p className="flex-1 text-xs font-medium truncate min-w-0" style={{ color: 'var(--color-ink, #111)' }}>
                    {wp.knowledgePoint}
                  </p>
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0',
                      wp.phase === 'detected'
                        ? 'bg-red-100 text-red-600 dark:bg-red-900/20 dark:text-red-400'
                        : wp.phase === 'learning'
                        ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400'
                        : 'bg-blue-100 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400',
                    )}
                  >
                  {wp.phase === 'detected' ? '待学习' : wp.phase === 'learning' ? '学习中' : '练习中'}
                </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${masteryPct}%`,
                        background: masteryPct >= 70 ? 'var(--color-success, #22c55e)' : masteryPct >= 40 ? 'var(--color-warning, #f59e0b)' : 'var(--color-error, #ef4444)',
                      }}
                    />
                  </div>
                  <span className="text-[9px] text-gray-400 w-7 text-right">{masteryPct}%</span>
                </div>
                <p className="text-[10px] text-gray-400">
                  {wp.recordIds?.length || 0} 道错题
                </p>
              </div>
              );
            })}
          </div>
          {weakPlans.length > 6 && (
            <p className="text-xs text-gray-400 text-center mt-2">还有 {weakPlans.length - 6} 个薄弱知识点...</p>
          )}
        </div>
      )}
    </div>
  );
};
