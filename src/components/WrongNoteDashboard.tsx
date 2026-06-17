/**
 * WrongNoteDashboard — 考研错题本主仪表盘
 *
 * 参考 Anki 间隔重复 + Quizlet 卡片模式。
 * 纯 props 驱动，不含 mock 数据。所有数据/回调由父组件传入。
 */

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Eye,
  RotateCcw,
  Search,
  BookOpen,
  StickyNote,
  Sparkles,
  X,
  Inbox,
} from 'lucide-react';
import { renderMathHtml } from '@/utils/mathHtml';

/* ════════════════════════════════════════════
   TypeScript 接口
   ════════════════════════════════════════════ */

export type ErrorType =
  | 'concept_forgotten'
  | 'misunderstood'
  | 'application_difficult'
  | 'knowledge_confused'
  | 'careless'
  | 'calculation_error'
  | 'method_wrong';

export type MasteryLevel =
  | 'unpracticed'
  | 'weak'
  | 'struggling'
  | 'learning'
  | 'mastered';

export interface WrongQuestion {
  id: string;
  subject: string;
  questionText: string;
  yourAnswer: string;
  correctAnswer: string;
  explanation: string;
  errorType: ErrorType;
  masteryLevel: MasteryLevel;
  lastReviewedAt: string;
  nextReviewAt: string;
  reviewCount: number;
}

export interface SubjectStats {
  subject: string;
  total: number;
  mastered: number;
  icon: string;
}

export interface WrongNoteDashboardCallbacks {
  onReviewStart: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onAddToToday: (questionId: string) => void;
  onViewSimilar: (questionId: string) => void;
  onSubjectSelect: (subject: string) => void;
  onViewAll: () => void;
  onViewNotes: () => void;
  onViewAnalysis: () => void;
  onSearch: (query: string) => void;
}

export interface WrongNoteDashboardProps extends WrongNoteDashboardCallbacks {
  questions: WrongQuestion[];
  subjectStats: SubjectStats[];
  /** 今日已复习题数（由父组件维护状态） */
  todayReviewed?: number;
  /** 今日总待复习题数 */
  todayTotal?: number;
}

/* ════════════════════════════════════════════
   常量 & 工具函数
   ════════════════════════════════════════════ */

const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  concept_forgotten: '概念遗忘',
  misunderstood: '概念误解',
  application_difficult: '应用困难',
  knowledge_confused: '知识混淆',
  careless: '粗心失误',
  calculation_error: '计算错误',
  method_wrong: '方法不当',
};

const MASTERY_LABELS: Record<MasteryLevel, string> = {
  unpracticed: '未练习',
  weak: '薄弱',
  struggling: '挣扎中',
  learning: '学习中',
  mastered: '已掌握',
};

/** 紧急度：根据 nextReviewAt 计算 */
type Urgency = 'critical' | 'urgent' | 'due' | 'normal';

function getUrgency(nextReviewAt: string): Urgency {
  const diff = new Date(nextReviewAt).getTime() - Date.now();
  if (diff < 0) {
    const overdueDays = Math.abs(diff) / 86400000;
    if (overdueDays > 3) return 'critical';
    if (overdueDays > 1) return 'urgent';
    return 'due';
  }
  if (diff / 86400000 < 1) return 'due';
  return 'normal';
}

const URGENCY_COLORS: Record<Urgency, string> = {
  critical: '#EF4444',
  urgent: '#F59E0B',
  due: '#1890FF',
  normal: '#E5E7EB',
};

/** 计算距上次复习的天数 */
function daysSince(isoDate: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 86400000));
}

/** 截取纯文本前 N 字（去除 LaTeX 标记） */
function truncateText(text: string, maxLen: number): string {
  const plain = text.replace(/\$[\s\S]*?\$/g, '[公式]').replace(/<[^>]+>/g, '');
  return plain.length > maxLen ? plain.slice(0, maxLen) + '…' : plain;
}

/* ════════════════════════════════════════════
   进度环子组件
   ════════════════════════════════════════════ */

function ProgressRing({
  completed,
  total,
  size = 100,
  strokeWidth = 7,
}: {
  completed: number;
  total: number;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = total > 0 ? Math.min(completed / total, 1) : 0;
  const offset = circumference * (1 - progress);

  return (
    <svg width={size} height={size} className="transform -rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#E6F4FF"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#1890FF"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-all duration-500 ease-out"
      />
      <text
        x={size / 2}
        y={size / 2}
        textAnchor="middle"
        dominantBaseline="central"
        className="transform rotate-90 origin-center"
        style={{ fontSize: size * 0.2, fontWeight: 700, fill: '#1F2937' }}
      >
        {completed}/{total}
      </text>
    </svg>
  );
}

/* ════════════════════════════════════════════
   展开卡片子组件
   ════════════════════════════════════════════ */

function ExpandableCard({
  question,
  expanded,
  onToggle,
  onMarkMastered,
  onAddToToday,
  onViewSimilar,
}: {
  question: WrongQuestion;
  expanded: boolean;
  onToggle: () => void;
  onMarkMastered: (id: string) => void;
  onAddToToday: (id: string) => void;
  onViewSimilar: (id: string) => void;
}) {
  const urgency = getUrgency(question.nextReviewAt);
  const urgencyColor = URGENCY_COLORS[urgency];
  const days = daysSince(question.lastReviewedAt);
  const contentRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<Animation | null>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const el = contentRef.current;
    if (!el) return;
    if (animRef.current) {
      try { animRef.current.commitStyles(); } catch {}
      animRef.current.cancel();
      animRef.current = null;
    }
    if (expanded) {
      const h = el.scrollHeight;
      el.style.height = '0px';
      el.style.overflow = 'hidden';
      void el.offsetHeight;
      animRef.current = el.animate(
        [{ height: '0px' }, { height: h + 'px' }],
        { duration: 200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
      );
      animRef.current.finished.then(() => {
        el.style.height = 'auto';
        el.style.overflow = 'visible';
        animRef.current = null;
      }).catch(() => { animRef.current = null; });
    } else {
      const h = el.scrollHeight;
      el.style.height = h + 'px';
      el.style.overflow = 'hidden';
      animRef.current = el.animate(
        [{ height: h + 'px' }, { height: '0px' }],
        { duration: 200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
      );
      animRef.current.finished.then(() => {
        el.style.height = '0px';
        animRef.current = null;
      }).catch(() => { animRef.current = null; });
    }
  }, [expanded]);

  return (
    <div
      className="rounded-xl overflow-hidden transition-shadow duration-200 cursor-pointer hover:shadow-md"
      style={{
        background: '#fff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
        borderLeft: `4px solid ${urgencyColor}`,
      }}
      onClick={onToggle}
    >
      {/* 收起态 */}
      <div className="px-4 py-3 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span
              className="text-xs font-medium px-2 py-0.5 rounded"
              style={{ background: '#F3F4F6', color: '#6B7280' }}
            >
              {question.subject}
            </span>
            {urgency === 'critical' && (
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded"
                style={{ background: '#FEE2E2', color: '#DC2626' }}
              >
                已逾期
              </span>
            )}
            {urgency === 'urgent' && (
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded"
                style={{ background: '#FEF3C7', color: '#D97706' }}
              >
                即将到期
              </span>
            )}
          </div>
          <div
            className="text-sm leading-relaxed text-gray-800 truncate"
            dangerouslySetInnerHTML={{
              __html: renderMathHtml(truncateText(question.questionText, 50)),
            }}
          />
          <div className="flex items-center gap-3 mt-1.5">
            <span className="text-xs text-gray-400">
              {days === 0 ? '今天复习过' : `${days} 天前复习`}
            </span>
            <span className="text-xs text-gray-400">
              已复习 {question.reviewCount} 次
            </span>
          </div>
        </div>
        <ChevronDown
          size={18}
          className="shrink-0 text-gray-400 transition-transform duration-200"
          style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </div>

      {/* 展开态 — Web Animations API 驱动高度动画 */}
      <div ref={contentRef} style={{ overflow: 'hidden', height: 0 }}>
          <div className="px-4 pb-4 space-y-3">
            {/* 完整题目 */}
            <div
              className="text-sm leading-relaxed text-gray-800"
              dangerouslySetInnerHTML={{
                __html: renderMathHtml(question.questionText),
              }}
            />

            {/* 你的答案 */}
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <AlertCircle size={14} className="text-amber-500" />
                <span className="text-xs font-semibold text-amber-600">你的答案</span>
              </div>
              <div
                className="text-sm rounded-lg p-3 bg-amber-50 text-amber-800"
                style={{ lineHeight: '1.6' }}
                dangerouslySetInnerHTML={{
                  __html: renderMathHtml(question.yourAnswer || '未作答'),
                }}
              />
            </div>

            {/* 正确答案 */}
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span className="text-xs font-semibold text-emerald-700">正确答案</span>
              </div>
              <div
                className="text-sm rounded-lg p-3 bg-emerald-50 text-emerald-800"
                style={{ lineHeight: '1.6' }}
                dangerouslySetInnerHTML={{
                  __html: renderMathHtml(question.correctAnswer),
                }}
              />
            </div>

            {/* 解析 */}
            {question.explanation && (
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <Eye size={14} className="text-blue-500" />
                  <span className="text-xs font-semibold text-blue-600">解析</span>
                </div>
                <div
                  className="text-sm rounded-lg p-3 bg-blue-50 text-gray-700"
                  style={{ lineHeight: '1.6' }}
                  dangerouslySetInnerHTML={{
                    __html: renderMathHtml(question.explanation),
                  }}
                />
              </div>
            )}

            {/* 操作栏 */}
            <div
              className="flex items-center gap-2 pt-2 border-t border-gray-100"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => onMarkMastered(question.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-green-50 text-green-700 hover:bg-green-100"
              >
                <CheckCircle2 size={14} />
                标记已掌握
              </button>
              <button
                onClick={() => onAddToToday(question.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-blue-50 text-blue-700 hover:bg-blue-100"
              >
                <RotateCcw size={14} />
                加入今日复习
              </button>
              <button
                onClick={() => onViewSimilar(question.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-gray-50 text-gray-600 hover:bg-gray-100"
              >
                <BookOpen size={14} />
                查看同类题
              </button>
            </div>
          </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════
   主组件
   ════════════════════════════════════════════ */

export default function WrongNoteDashboard({
  questions,
  subjectStats,
  todayReviewed = 0,
  todayTotal = 0,
  onReviewStart,
  onMarkMastered,
  onAddToToday,
  onViewSimilar,
  onSubjectSelect,
  onViewAll,
  onViewNotes,
  onViewAnalysis,
  onSearch,
}: WrongNoteDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(new Set());

  /* ---------- 搜索 ---------- */
  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchQuery(value);
      onSearch(value);
    },
    [onSearch],
  );

  /* ---------- 过滤 & 排序 ---------- */
  const visibleQuestions = useMemo(() => {
    let list = questions.filter((q) => !masteredIds.has(q.id));

    // 搜索过滤
    if (searchQuery.trim()) {
      const kw = searchQuery.trim().toLowerCase();
      list = list.filter(
        (q) =>
          q.questionText.toLowerCase().includes(kw) ||
          q.yourAnswer.toLowerCase().includes(kw) ||
          q.correctAnswer.toLowerCase().includes(kw),
      );
    }

    // 按紧急度排序：critical > urgent > due > normal
    const urgencyOrder: Record<Urgency, number> = {
      critical: 0,
      urgent: 1,
      due: 2,
      normal: 3,
    };
    list.sort((a, b) => {
      const ua = urgencyOrder[getUrgency(a.nextReviewAt)];
      const ub = urgencyOrder[getUrgency(b.nextReviewAt)];
      if (ua !== ub) return ua - ub;
      return new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime();
    });

    return list;
  }, [questions, searchQuery, masteredIds]);

  /* ---------- 今日到期数 ---------- */
  const dueTodayCount = useMemo(
    () =>
      questions.filter((q) => {
        const diff = new Date(q.nextReviewAt).getTime() - Date.now();
        return diff <= 0 || diff / 86400000 < 1;
      }).length,
    [questions],
  );

  /* ---------- 标记已掌握（带动画移除） ---------- */
  const handleMarkMastered = useCallback(
    (id: string) => {
      setMasteredIds((prev) => new Set(prev).add(id));
      onMarkMastered(id);
    },
    [onMarkMastered],
  );

  /* ---------- 展开/收起 ---------- */
  const toggleExpand = useCallback(
    (id: string) => {
      setExpandedId((prev) => (prev === id ? null : id));
    },
    [],
  );

  /* ---------- 实际统计（含已掌握） ---------- */
  const effectiveReviewed = todayReviewed + masteredIds.size;
  const effectiveTotal = todayTotal || dueTodayCount;

  return (
    <div className="min-h-screen" style={{ background: '#F5F7FA' }}>
      <div className="max-w-[768px] mx-auto px-4 py-6 space-y-5">

        {/* ── 1. 今日复习仪表盘 ── */}
        <div
          className="rounded-2xl p-5 flex items-center gap-5"
          style={{
            background: '#fff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
          }}
        >
          <ProgressRing completed={effectiveReviewed} total={effectiveTotal || 1} size={100} />
          <div className="flex-1">
            <p className="text-sm text-gray-500 mb-0.5">今日已复习</p>
            <p className="text-2xl font-bold text-gray-800">
              {effectiveReviewed}
              <span className="text-base font-normal text-gray-400">
                {' '}
                / {effectiveTotal || 0} 题
              </span>
            </p>
            <p className="text-xs text-amber-500 mt-1 font-medium">
              今日到期 {dueTodayCount} 题
            </p>
            <button
              onClick={() => onReviewStart('')}
              className="mt-3 flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-white transition-colors hover:opacity-90"
              style={{ background: '#1890FF' }}
            >
              <RotateCcw size={15} />
              开始今日复习
            </button>
          </div>
        </div>

        {/* ── 2. 学科入口网格 ── */}
        {subjectStats.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {subjectStats.map((s) => {
              const pct = s.total > 0 ? Math.round((s.mastered / s.total) * 100) : 0;
              return (
                <button
                  key={s.subject}
                  onClick={() => onSubjectSelect(s.subject)}
                  className="rounded-xl p-4 text-left transition-shadow hover:shadow-md"
                  style={{
                    background: '#fff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                  }}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xl">{s.icon}</span>
                    <span className="text-sm font-semibold text-gray-800 truncate">
                      {s.subject}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mb-2">
                    {s.total} 道错题 · 已掌握 {s.mastered}
                  </p>
                  <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        background:
                          pct >= 70 ? '#10B981' : pct >= 40 ? '#F59E0B' : '#1890FF',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* ── 搜索框 ── */}
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            placeholder="搜索题目内容…"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border-0 outline-none transition-shadow focus:ring-2 focus:ring-blue-200"
            style={{
              background: '#fff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
              color: '#1F2937',
            }}
          />
          {searchQuery && (
            <button
              onClick={() => handleSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* ── 3. 今日任务列表 ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-800">今日任务</h2>
            <span className="text-xs text-gray-400">{visibleQuestions.length} 题</span>
          </div>

          {visibleQuestions.length === 0 ? (
            <div
              className="rounded-xl py-16 flex flex-col items-center"
              style={{
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
              }}
            >
              <Inbox size={40} className="text-gray-300 mb-3" />
              <p className="text-sm text-gray-400">
                {searchQuery ? '无匹配结果' : '暂无待复习题目 🎉'}
              </p>
              {searchQuery && (
                <button
                  onClick={() => handleSearchChange('')}
                  className="mt-2 text-xs text-blue-500 hover:text-blue-600"
                >
                  清除搜索
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleQuestions.map((q) => (
                <ExpandableCard
                  key={q.id}
                  question={q}
                  expanded={expandedId === q.id}
                  onToggle={() => toggleExpand(q.id)}
                  onMarkMastered={handleMarkMastered}
                  onAddToToday={onAddToToday}
                  onViewSimilar={onViewSimilar}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── 4. 底部快捷入口 ── */}
        <div className="grid grid-cols-3 gap-3 pb-4">
          {[
            {
              label: '全部错题',
              icon: <BookOpen size={18} />,
              onClick: onViewAll,
              bg: '#EFF6FF',
              fg: '#2563EB',
            },
            {
              label: '笔记整理',
              icon: <StickyNote size={18} />,
              onClick: onViewNotes,
              bg: '#FEF3C7',
              fg: '#D97706',
            },
            {
              label: 'AI 分析',
              icon: <Sparkles size={18} />,
              onClick: onViewAnalysis,
              bg: '#F3E8FF',
              fg: '#7C3AED',
            },
          ].map((item) => (
            <button
              key={item.label}
              onClick={item.onClick}
              className="flex flex-col items-center gap-1.5 py-4 rounded-xl transition-shadow hover:shadow-md"
              style={{
                background: '#fff',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
              }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ background: item.bg, color: item.fg }}
              >
                {item.icon}
              </div>
              <span className="text-xs font-medium text-gray-700">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
