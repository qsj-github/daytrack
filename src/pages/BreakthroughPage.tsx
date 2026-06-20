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
import { computeRound2Recommendations, type KnowledgeRecommendation } from '@/services/round2RecommendationService';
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
      'group flex flex-col items-start gap-2.5 rounded-2xl p-5 text-left transition-all duration-300 relative overflow-hidden',
      disabled
        ? 'opacity-40 cursor-not-allowed border-2 border-dashed border-gray-200 bg-gray-50/80'
        : 'bg-white border-2 border-transparent hover:border-indigo-200 hover:-translate-y-0.5 cursor-pointer',
    )}
    style={!disabled ? { backgroundColor: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' } : { backgroundColor: bgColor }}
  >
    <div className="flex items-center gap-3">
      <div
        className={cn(
          'w-11 h-11 rounded-xl flex items-center justify-center transition-transform duration-200',
          !disabled && 'group-hover:scale-110',
        )}
        style={{ background: disabled ? `${color}18` : `linear-gradient(135deg, ${color}20, ${color}30)`, color }}
      >
        {icon}
      </div>
      <span className="text-sm font-semibold text-gray-900">{title}</span>
    </div>
    <p className="text-xs text-gray-400 ml-14">{subtitle}</p>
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
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all border cursor-pointer"
        style={{
          backgroundColor: '#fff',
          borderColor: '#e5e7eb',
          color: '#4b5563',
          boxShadow: '0 1px 2px 0 rgba(0,0,0,0.05)',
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
              'w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors',
              value === 'all'
                ? 'bg-indigo-50 text-indigo-600 font-bold'
                : 'text-gray-500 hover:bg-gray-50',
            )}
          >
            全部章节
          </button>
          {chapters.map((ch) => (
            <button
              key={ch}
              onClick={() => { onChange(ch); setOpen(false); }}
              className={cn(
                'w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors',
                ch === value
                  ? 'bg-indigo-50 text-indigo-600 font-bold'
                  : 'text-gray-500 hover:bg-gray-50',
              )}
            >
              <span className="flex-1">{ch}</span>
              <span className="text-xs text-gray-400">{getTextbookQuestions(subject, ch).length}题</span>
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
  const [round2Recs, setRound2Recs] = useState<KnowledgeRecommendation[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const subjects = useMemo(() => getAllSubjects().filter((s) => s.id.startsWith('wangdao-')), []);
  const chapters = useMemo(() => (subject ? getAvailableChapters(subject) : []), [subject]);

  // 科目 ID → 题目中使用的中文科目名（如 'wangdao-structures' → '数据结构'）
  const subjectNameMap: Record<string, string> = {
    'wangdao-structures': '数据结构',
    'wangdao-organization': '计算机组成原理',
    'wangdao-network': '计算机网络',
    'wangdao-os': '操作系统',
  };
  const subjectName = subjectNameMap[subject] || subject;

  useEffect(() => {
    const all = getAllSubjects().filter((s) => s.id.startsWith('wangdao-'));
    if (all.length > 0 && !subject) setSubject(all[0].id);
    progressStore.fetchAll();
    weaknessStore.fetchPlans();
  }, []);

  useEffect(() => {
    if (!subject) return;
    const userId = useAuthStore.getState().currentUser?.id || 'main';
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.subject === subjectName)
      .reverse()
      .sortBy('answeredAt')
      .then((rs) => setRecentRecords(rs.slice(0, 20)));
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subjectName)
      .count()
      .then(setWrongCount);
    getReviewPriorities(userId, 6).then(setReviewPriorities).catch(() => {});
  }, [subject, subjectName]);

  // 二轮复习推荐
  useEffect(() => {
    if (!subject) return;
    computeRound2Recommendations(subject, 10).then(setRound2Recs).catch(() => {});
  }, [subject]);

  // Feedback toast auto-dismiss
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const weakSpotCount = useMemo(
    () => weaknessStore.getPlansBySubject(subjectName).filter((p: { phase: string }) => p.phase !== 'mastered').length,
    [subjectName, weaknessStore.plans],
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
    () => weaknessStore.getPlansBySubject(subjectName).filter((p: { phase: string }) => p.phase !== 'mastered'),
    [subjectName, weaknessStore.plans],
  );

  if (!subject) return null;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* ── Header ── */}
      <div className="flex items-start gap-5">
        <div className="w-14 h-14 rounded-xl flex items-center justify-center text-white shrink-0" style={{ background: 'linear-gradient(135deg, #8b5cf6, #a78bfa)', boxShadow: '0 8px 20px rgba(139, 92, 246, 0.25)' }}>
          <Zap size={28} />
        </div>
        <div>
          <h1 className="text-2xl font-bold" style={{ color: '#111827', letterSpacing: '-0.5px' }}>专项突破</h1>
          <p className="text-[15px]" style={{ color: '#6b7280' }}>针对薄弱环节精准训练，高效提升应试能力</p>
        </div>
      </div>

      {/* ── Feedback Toast ── */}
      {feedback && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 animate-fade-in">
          <AlertCircle size={14} className="text-amber-600 shrink-0" />
          <span className="text-sm font-medium text-amber-700">{feedback}</span>
          <button onClick={() => setFeedback(null)} className="ml-auto text-amber-400 hover:text-amber-600">
            ×
          </button>
        </div>
      )}

      {/* ── Two-Column Layout ── */}
      <div className="flex gap-6 items-start">
        {/* ── Left Column ── */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* ── Selectors ── */}
          <div className="flex flex-wrap items-center gap-3">
        <nav className="bg-white rounded-2xl p-1.5 flex-1 min-w-0" style={{ boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}>
          <div className="flex gap-1">
            {subjects.map((s) => (
              <button
                key={s.id}
                onClick={() => { setSubject(s.id); setChapterId('all'); }}
                className={cn(
                  'flex-1 py-2.5 px-6 rounded-xl text-sm font-medium transition-all text-center whitespace-nowrap border-none cursor-pointer',
                  subject === s.id
                    ? 'text-white'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 bg-transparent',
                )}
                style={subject === s.id ? { background: '#6366f1', boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)' } : undefined}
              >
                {s.name}
              </button>
            ))}
          </div>
        </nav>
        <ChapterSelect chapters={chapters} value={chapterId} subject={subject} onChange={setChapterId} />
      </div>

      {/* ── Quick Stats ── */}
      <div className="grid grid-cols-3 gap-5">
        {[
          { label: '错题总数', value: wrongCount, icon: <AlertCircle size={20} />, color: '#ef4444', bg: '#fef2f2', topBar: 'linear-gradient(90deg, #ef4444, #f87171)' },
          { label: '薄弱知识点', value: weakSpotCount, icon: <Zap size={20} />, color: '#f59e0b', bg: '#fffbeb', topBar: 'linear-gradient(90deg, #f59e0b, #fbbf24)' },
          { label: '模拟考试次数', value: mockScores.length, icon: <TrendingUp size={20} />, color: '#3b82f6', bg: '#eff6ff', topBar: 'linear-gradient(90deg, #3b82f6, #60a5fa)' },
        ].map((s) => (
          <div
            key={s.label}
            className="bg-white rounded-2xl p-5 relative overflow-hidden transition-all duration-200 hover:-translate-y-0.5"
            style={{ boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
          >
            <div
              className="absolute top-0 left-0 right-0 h-[3px]"
              style={{ background: s.topBar }}
            />
            <div
              className="w-10 h-10 rounded-[10px] flex items-center justify-center mb-3"
              style={{ backgroundColor: s.bg, color: s.color }}
            >
              {s.icon}
            </div>
            <p className="text-3xl font-bold text-gray-900 leading-none mb-1">{s.value}</p>
            <p className="text-sm text-gray-500 font-medium">{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── Core Training ── */}
      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
          <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
          核心训练
        </h2>
        <div className="grid grid-cols-2 gap-4">
          <OperationCard
            icon={<BookMarked size={18} />}
            title="错题重做"
            subtitle={wrongCount > 0 ? `${wrongCount} 道错题待巩固` : '暂无错题，继续加油！'}
            color="var(--color-error, #ef4444)"
            bgColor="var(--card-tint-rose, #fff1f2)"
            onClick={async () => {
              await store.startWrongQuestionPractice(subjectName);
              if (usePracticeStore.getState().mode) navigate('/practice');
              else setFeedback('暂无错题，请先完成章节练习');
            }}
          />
          <OperationCard
            icon={<Target size={18} />}
            title="二轮复习"
            subtitle={weakSpotCount > 0 ? `${weakSpotCount} 个薄弱知识点` : '暂无弱项数据'}
            color="var(--color-primary, #8b5cf6)"
            bgColor="var(--card-tint-lavender, #f5f3ff)"
            onClick={async () => {
              await store.startWeakSpotPractice(subjectName);
              if (usePracticeStore.getState().mode) navigate('/practice');
              else setFeedback('暂无薄弱知识点，请先完成练习');
            }}
          />
        </div>
      </div>

      {/* ── Exam & Analysis ── */}
      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
          <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
          考试 & 分析
        </h2>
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
          <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
            <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
            近期表现
          </h2>
          <div
            className="rounded-2xl p-5 space-y-3"
            style={{ background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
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
          <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
            <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
            章节薄弱分析
          </h2>
          <div
            className="rounded-2xl p-5 space-y-2"
            style={{ background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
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
          <h2 className="text-lg font-bold text-gray-900 mb-5 flex items-center gap-2">
            <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
            模考成绩趋势
          </h2>
          <div
            className="rounded-2xl p-5"
            style={{ background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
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

      {/* ── Weak Plans ── */}
      {weakPlans.length > 0 && (
        <div>
          <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
            <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
            薄弱知识点
          </h2>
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

      {/* ── 二轮复习推荐 ── */}
      {round2Recs.length > 0 && (
        <div>
          <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
            <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
            二轮复习推荐
          </h2>
          <div
            className="rounded-2xl p-4 space-y-2"
            style={{ background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
          >
            {round2Recs.map((rec) => (
              <div key={rec.nodeId} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate" style={{ color: '#374151' }}>{rec.label}</p>
                  <p className="text-[10px] truncate" style={{ color: '#9ca3af' }}>{rec.chapter}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-[60px] h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: '#f3f4f6' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round(rec.score * 100)}%`,
                        background: rec.score >= 0.6 ? '#ef4444' : rec.score >= 0.4 ? '#f59e0b' : '#10b981',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-bold w-6 text-right" style={{ color: '#6b7280' }}>
                    {Math.round(rec.score * 100)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
        </div>

        {/* ── Right Column: 知识图谱 · 复习优先 ── */}
        {reviewPriorities.length > 0 && (
          <div className="w-80 shrink-0 hidden lg:block">
            <div className="sticky top-6">
              <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
                <span className="inline-block w-1 h-5 rounded-sm" style={{ background: 'linear-gradient(180deg, #6366f1, #818cf8)' }} />
                知识图谱 · 复习优先
              </h2>
              <div
                className="rounded-2xl p-4 space-y-2"
                style={{ background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}
              >
                {reviewPriorities.map((rp) => (
                  <button
                    key={`${rp.subject}-${rp.chapter}`}
                    onClick={() => navigate(`/knowledge?subject=${rp.subject}`)}
                    className="flex justify-between items-center px-3 py-3 rounded-xl transition-colors hover:bg-gray-50 cursor-pointer"
                  >
                    <span className="text-xs font-medium truncate min-w-0" style={{ color: '#374151' }} title={rp.chapter}>
                      {rp.chapter}
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="w-[80px] h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: '#f3f4f6' }}>
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${rp.masteryScore}%`,
                            background: rp.masteryScore >= 70 ? '#10b981' : rp.masteryScore >= 40 ? '#f59e0b' : '#ef4444',
                          }}
                        />
                      </div>
                      <span
                        className="text-xs font-bold w-7 text-right"
                        style={{ color: rp.masteryScore >= 70 ? '#10b981' : rp.masteryScore >= 40 ? '#f59e0b' : '#ef4444' }}
                      >
                        {rp.masteryScore}%
                      </span>
                    </div>
                  </button>
                ))}
                <div className="flex justify-center mt-3 pt-3" style={{ borderTop: '1px solid #f3f4f6' }}>
                  <button
                    onClick={() => navigate('/knowledge')}
                    className="flex items-center gap-1.5 text-xs font-medium transition-all hover:gap-2.5 cursor-pointer"
                    style={{ color: '#6366f1' }}
                  >
                    查看完整知识图谱
                    <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
