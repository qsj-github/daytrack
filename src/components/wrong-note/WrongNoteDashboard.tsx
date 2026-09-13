import { useMemo, useState } from 'react';
import {
  ChevronRight, ChevronDown, Zap, FileText, Network, Sparkles,
  Layers, CheckCircle2, BookOpen, AlertTriangle, Target, Flame,
} from 'lucide-react';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { getQuestionById } from '@/data/questions';
import type { PracticeRecord, WeaknessPlan } from '@/types';

interface Props {
  allRecords: PracticeRecord[];
  genesByRecordId: Map<string, { id: string; category: string }[]>;
  onStartReview: (records: PracticeRecord[]) => void;
  onNavigate: (view: 'manage', filter?: string) => void;
  onAskTutor: (questionId: string) => void;
}

const MASTERY_GOAL = 80; // 掌握度目标(占位常量)

export default function WrongNoteDashboard({
  allRecords,
  onStartReview,
  onNavigate,
  onAskTutor,
}: Props) {
  const { plans, getTodayReviewQueue, getWrongNotesByPaper, getWrongNotesByKnowledgePoint } = useWrongNoteStore();
  const currentStreak = useCheckinStore((s) => s.currentStreak);

  const queue = useMemo(() => getTodayReviewQueue(), [getTodayReviewQueue]);
  const byPaper = getWrongNotesByPaper();
  const byKP = getWrongNotesByKnowledgePoint();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-start">
      {/* ① 今日复习 Hero */}
      <div className="lg:col-span-5 lg:row-span-2">
        <Hero queueCount={queue.length} streak={currentStreak} onStart={() => onStartReview(queue)} />
      </div>

      {/* ③ 复习方式 */}
      <div className="lg:col-span-4">
        <ReviewModes
          byPaper={byPaper}
          byKP={byKP}
          queue={queue}
          onStartReview={onStartReview}
        />
      </div>

      {/* ⑥ 掌握度目标 */}
      <div className="lg:col-span-4">
        <MasteryGoal allRecords={allRecords} plans={plans} />
      </div>

      {/* ② 今日队列 */}
      <div className="lg:col-span-3 lg:row-span-2">
        <TodayQueue queue={queue} onStartReview={onStartReview} onAskTutor={onAskTutor} />
      </div>

      {/* ④ 统计卡(通栏) */}
      <div className="md:col-span-2 lg:col-span-12">
        <StatCards allRecords={allRecords} plans={plans} onNavigate={onNavigate} />
      </div>

      {/* ⑤ 近 7 日趋势 */}
      <div className="lg:col-span-7">
        <TrendChart allRecords={allRecords} />
      </div>

      {/* ⑦ 连续打卡 */}
      <div className="md:col-span-1 lg:col-span-5">
        <StreakCard streak={currentStreak} />
      </div>
    </div>
  );
}

/* ============ ① Hero ============ */
function Hero({ queueCount, streak, onStart }: { queueCount: number; streak: number; onStart: () => void }) {
  const filled = queueCount > 0;
  return (
    <div
      className="rounded-lg p-5 text-white overflow-hidden relative"
      style={{ background: 'linear-gradient(160deg, #6B6BE0 0%, #4C4CC8 100%)', border: '2px solid #3434A0', boxShadow: '4px 4px 0 0 rgba(42,42,58,0.82)' }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wider uppercase opacity-85">今日复习</span>
        <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.3)' }}>
          <Flame size={11} className="inline-block mr-1" />连续 {streak} 天
        </span>
      </div>
      <div className="flex items-center gap-4 my-4">
        <div
          className="w-[60px] h-[60px] rounded-full relative shrink-0"
          style={{ background: filled ? '#fff' : 'rgba(255,255,255,0.22)' }}
        >
          <div className="absolute inset-[7px] rounded-full flex items-center justify-center" style={{ background: '#4C4CC8' }}>
            <span className="text-base font-extrabold">{queueCount}</span>
          </div>
        </div>
        <div>
          <div className="text-2xl font-extrabold leading-tight">今日 {queueCount} 道</div>
          <div className="text-xs opacity-80 mt-1">{filled ? '全部到期 · 立即巩固' : '今日已清空'}</div>
        </div>
      </div>
      <button
        onClick={onStart}
        className="w-full bg-white text-[#4C4CC8] rounded-md text-sm font-extrabold py-2.5"
      >
        ▶ 开始今日复习
      </button>
    </div>
  );
}

/* ============ ③ 复习方式 ============ */
function ReviewModes({ byPaper, byKP, queue, onStartReview }: {
  byPaper: Map<string, PracticeRecord[]>;
  byKP: Map<string, PracticeRecord[]>;
  queue: PracticeRecord[];
  onStartReview: (records: PracticeRecord[]) => void;
}) {
  const [open, setOpen] = useState<'paper' | 'knowledge' | null>(null);

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)' }}>
      <div className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink)' }}>复习方式</div>

      <button
        onClick={() => onStartReview(queue)}
        className="w-full flex items-center gap-3 py-2 text-sm"
        style={{ color: '#3A3AA8', fontWeight: 700 }}
      >
        <span className="w-7 h-7 rounded-md flex items-center justify-center" style={{ background: 'var(--color-primary)', color: '#fff' }}>
          <Zap size={15} />
        </span>
        智能复习
        <ChevronRight size={14} className="ml-auto" style={{ color: 'var(--color-muted)' }} />
      </button>

      <ModeToggle icon={FileText} label="按试卷" expanded={open === 'paper'} onClick={() => setOpen(open === 'paper' ? null : 'paper')} />
      {open === 'paper' && (
        <div className="pb-1">
          {byPaper.size === 0 ? (
            <p className="text-xs py-2 text-center" style={{ color: 'var(--color-muted)' }}>暂无试卷错题</p>
          ) : (
            [...byPaper.entries()].map(([paper, records]) => (
              <button
                key={paper}
                onClick={() => onStartReview(records)}
                className="w-full flex items-center justify-between gap-2 py-1.5 text-xs text-left"
                style={{ color: 'var(--color-steel)' }}
              >
                <span className="truncate">{paper}</span>
                <span className="shrink-0" style={{ color: 'var(--color-primary)' }}>{records.length} 道 ›</span>
              </button>
            ))
          )}
        </div>
      )}

      <ModeToggle icon={Network} label="按知识点" expanded={open === 'knowledge'} onClick={() => setOpen(open === 'knowledge' ? null : 'knowledge')} />
      {open === 'knowledge' && (
        <div className="pb-1">
          {byKP.size === 0 ? (
            <p className="text-xs py-2 text-center" style={{ color: 'var(--color-muted)' }}>暂无知识点错题</p>
          ) : (
            [...byKP.entries()].map(([kp, records]) => (
              <button
                key={kp}
                onClick={() => onStartReview(records)}
                className="w-full flex items-center justify-between gap-2 py-1.5 text-xs text-left"
                style={{ color: 'var(--color-steel)' }}
              >
                <span className="truncate">{kp}</span>
                <span className="shrink-0" style={{ color: 'var(--color-primary)' }}>{records.length} 道 ›</span>
              </button>
            ))
          )}
        </div>
      )}

      <div className="flex items-center gap-3 py-2 text-sm" style={{ color: 'var(--color-steel)', fontWeight: 500 }}>
        <span className="w-7 h-7 rounded-md flex items-center justify-center" style={{ background: 'var(--color-surface)', color: 'var(--color-primary)' }}>
          <Sparkles size={15} />
        </span>
        AI 错因诊断
      </div>
    </div>
  );
}

function ModeToggle({ icon: Icon, label, expanded, onClick }: {
  icon: typeof FileText;
  label: string;
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 py-2 text-sm border-t"
      style={{ borderColor: 'var(--color-hairline-soft)', color: 'var(--color-steel)', fontWeight: 500 }}
    >
      <span className="w-7 h-7 rounded-md flex items-center justify-center" style={{ background: 'var(--color-surface)', color: 'var(--color-primary)' }}>
        <Icon size={15} />
      </span>
      {label}
      {expanded ? (
        <ChevronDown size={14} className="ml-auto" style={{ color: 'var(--color-muted)' }} />
      ) : (
        <ChevronRight size={14} className="ml-auto" style={{ color: 'var(--color-muted)' }} />
      )}
    </button>
  );
}

/* ============ ② 今日队列 ============ */
function TodayQueue({ queue, onStartReview, onAskTutor }: { queue: PracticeRecord[]; onStartReview: (r: PracticeRecord[]) => void; onAskTutor: (questionId: string) => void }) {
  const display = queue.slice(0, 3);
  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)' }}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-bold" style={{ color: 'var(--color-ink)' }}>今日队列</span>
        <span className="text-xs font-bold" style={{ color: 'var(--color-primary)' }}>全部 {queue.length} ›</span>
      </div>
      {display.length === 0 ? (
        <p className="text-xs py-6 text-center" style={{ color: 'var(--color-muted)' }}>今日无到期错题</p>
      ) : (
        <div className="flex flex-col">
          {display.map((r) => (
            <button
              key={r.id}
              onClick={() => onStartReview([r])}
              className="flex items-center gap-2 py-2 text-xs text-left"
              style={{ borderTop: '1px dashed var(--color-hairline-soft)', color: 'var(--color-steel)' }}
            >
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: 'var(--color-surface)', color: 'var(--color-steel)' }}>
                {r.subject}
              </span>
              <span className="truncate">{getQuestionById(r.questionId)?.question ?? r.questionId}</span>
              <button
                onClick={(e) => { e.stopPropagation(); onAskTutor(r.questionId); }}
                className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded"
                style={{ background: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
                aria-label="AI 解析"
              >
                AI 解析
              </button>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============ ④ 统计卡 ============ */
function StatCards({ allRecords, plans, onNavigate }: {
  allRecords: PracticeRecord[];
  plans: WeaknessPlan[];
  onNavigate: Props['onNavigate'];
}) {
  const stats = useMemo(() => {
    let mastered = 0, learning = 0, failing = 0;
    allRecords.forEach((r) => {
      const plan = plans.find((p) => p.recordIds.includes(r.id));
      const level = deriveMasteryLevel(r, plan);
      if (level === 'mastered') mastered++;
      else if (level === 'failing' || level === 'struggling') failing++;
      else learning++;
    });
    return { total: allRecords.length, mastered, learning, failing };
  }, [allRecords, plans]);

  const cards = [
    { label: '总错题', value: stats.total, icon: Layers, filter: undefined, color: 'var(--color-ink)', bg: 'var(--color-surface)' },
    { label: '已掌握', value: stats.mastered, icon: CheckCircle2, filter: 'mastered', color: 'var(--color-success)', bg: 'var(--color-success-soft)' },
    { label: '学习中', value: stats.learning, icon: BookOpen, filter: 'learning', color: 'var(--color-warning)', bg: 'var(--color-warning-soft)' },
    { label: '薄弱', value: stats.failing, icon: AlertTriangle, filter: 'failing', color: 'var(--color-error)', bg: 'var(--color-error-soft)' },
  ] as const;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <button
            key={c.label}
            onClick={() => c.filter && onNavigate('manage', c.filter)}
            disabled={!c.filter}
            className="relative rounded-lg p-3 text-left"
            style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)', boxShadow: '2px 2px 0 0 rgba(42,42,58,0.12)', cursor: c.filter ? 'pointer' : 'default' }}
          >
            {c.filter && (
              <span className="absolute top-2.5 right-2.5 text-sm" style={{ color: 'var(--color-primary)' }}>›</span>
            )}
            <span className="w-7 h-7 rounded-md flex items-center justify-center" style={{ background: c.bg, color: c.color }}>
              <Icon size={15} />
            </span>
            <div className="text-2xl font-extrabold mt-2" style={{ color: c.color }}>{c.value}</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--color-muted)' }}>{c.label}</div>
          </button>
        );
      })}
    </div>
  );
}

/* ============ ⑤ 近 7 日趋势 ============ */
function TrendChart({ allRecords }: { allRecords: PracticeRecord[] }) {
  const trend = useMemo(() => {
    const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const today = startOfDay(Date.now());
    const counts = new Map<number, number>();
    allRecords.forEach((r) => counts.set(startOfDay(r.answeredAt), (counts.get(startOfDay(r.answeredAt)) || 0) + 1));
    const days: { label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const day = today - i * 86400000;
      const d = new Date(day);
      days.push({ label: i === 0 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`, count: counts.get(day) || 0 });
    }
    return days;
  }, [allRecords]);
  const max = Math.max(...trend.map((t) => t.count), 1);

  return (
    <div className="rounded-lg p-4 h-full" style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)' }}>
      <div className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink)' }}>近 7 日新增</div>
      <div className="flex items-end gap-2 h-24">
        {trend.map((t) => (
          <div key={t.label} className="flex-1 flex flex-col items-center gap-1">
            <div
              className="w-full rounded-t-sm"
              style={{ height: `${Math.max((t.count / max) * 100, t.count > 0 ? 12 : 3)}%`, background: t.count > 0 ? 'var(--color-primary)' : 'var(--color-hairline-soft)', minHeight: 3 }}
            />
            <span className="text-[10px]" style={{ color: 'var(--color-muted)' }}>{t.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============ ⑥ 掌握度目标 ============ */
function MasteryGoal({ allRecords, plans }: { allRecords: PracticeRecord[]; plans: WeaknessPlan[] }) {
  const mastered = useMemo(() => {
    return allRecords.filter((r) => {
      const plan = plans.find((p) => p.recordIds.includes(r.id));
      return deriveMasteryLevel(r, plan) === 'mastered';
    }).length;
  }, [allRecords, plans]);
  const pct = allRecords.length ? Math.round((mastered / allRecords.length) * 100) : 0;
  const remain = Math.max(Math.round(((MASTERY_GOAL - pct) / 100) * allRecords.length), 0);
  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)' }}>
      <div className="flex items-center gap-2 mb-2">
        <Target size={14} style={{ color: 'var(--color-primary)' }} />
        <span className="text-sm font-bold" style={{ color: 'var(--color-ink)' }}>掌握度目标</span>
      </div>
      <div className="text-2xl font-extrabold" style={{ color: 'var(--color-success)' }}>{pct}%</div>
      <div className="h-2.5 rounded-full mt-2 mb-1.5 overflow-hidden" style={{ background: 'var(--color-surface)' }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-success)' }} />
      </div>
      <div className="text-xs" style={{ color: 'var(--color-muted)' }}>已掌握 {pct}% · 目标 {MASTERY_GOAL}% · 还差 {remain} 题</div>
    </div>
  );
}

/* ============ ⑦ 连续打卡 ============ */
function StreakCard({ streak }: { streak: number }) {
  return (
    <div className="rounded-lg p-4 h-full flex flex-col items-center justify-center" style={{ background: 'var(--color-canvas)', border: '2px solid var(--color-hairline)' }}>
      <Flame size={20} style={{ color: 'var(--color-warning)' }} />
      <div className="text-3xl font-extrabold leading-tight mt-1" style={{ color: 'var(--color-ink)' }}>
        {streak}<span className="text-xs font-semibold ml-0.5" style={{ color: 'var(--color-muted)' }}>天</span>
      </div>
      <div className="text-xs mt-1" style={{ color: 'var(--color-muted)' }}>连续打卡记录</div>
    </div>
  );
}