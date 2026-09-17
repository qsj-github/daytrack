import { useEffect, useState } from 'react';
import { BarChart3, Target, BookOpen, Brain, AlertTriangle, Flame, Zap, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { SUBJECTS } from '@/data/knowledgeBase';
import { getAllNodeMastery, type NodeMastery } from '@/services/knowledgeGraphService';
import { ROUTES } from '@/constants/routes';
import type { PracticeRecord } from '@/types';

function getDateKey(ts: number): string {
  const d = new Date(ts);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

interface SubjectStat {
  subjectId: string;
  total: number;
  correct: number;
}

function rateColor(rate: number): string {
  return rate >= 60 ? 'var(--color-success)' : rate >= 40 ? 'var(--color-warning)' : 'var(--color-error)';
}

/** 次级指标卡片 */
function MetricCard({
  icon, value, label, tint, color,
}: {
  icon: React.ReactNode;
  value: string | number;
  label: string;
  tint: string;
  color: string;
}) {
  return (
    <div className="card-feature" style={{ padding: '20px' }}>
      <div className="w-9 h-9 rounded-md flex items-center justify-center mb-3" style={{ backgroundColor: tint, color }}>
        {icon}
      </div>
      <p className="text-h3" style={{ color: 'var(--color-ink)' }}>{value}</p>
      <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>{label}</p>
    </div>
  );
}

/** 快捷入口卡片：突出项目重点功能，串起各模块联动 */
function QuickLink({
  icon, label, desc, tint, color, onClick,
}: {
  icon: React.ReactNode;
  label: string;
  desc: string;
  tint: string;
  color: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="card-feature w-full text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
      style={{ padding: '16px' }}
    >
      <div className="w-9 h-9 rounded-md flex items-center justify-center mb-2.5" style={{ backgroundColor: tint, color }}>
        {icon}
      </div>
      <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>{label}</p>
      <p className="text-micro mt-0.5" style={{ color: 'var(--color-steel)' }}>{desc}</p>
    </button>
  );
}

export function StatsPage() {
  const navigate = useNavigate();
  const [practiceRecords, setPracticeRecords] = useState<PracticeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [weakNodes, setWeakNodes] = useState<NodeMastery[]>([]);

  const streak = useCheckinStore((s) => s.currentStreak);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const currentUser = useAuthStore.getState().currentUser;
      const userId = currentUser?.id || 'main';
      const practice = (await db.practiceRecords
        .where('userId').equals(userId)
        .toArray())
        .sort((a, b) => b.answeredAt - a.answeredAt) as PracticeRecord[];
      setPracticeRecords(practice);
      // 连续打卡（checkin store 持久化了 currentStreak，这里刷新最新数据）
      useCheckinStore.getState().loadCheckins(userId).catch(() => undefined);
      // 薄弱知识点（与知识图谱同源）
      if (currentUser) {
        getAllNodeMastery(currentUser.id)
          .then((list) => {
            setWeakNodes(
              list
                .filter((n) => n.needsReview)
                .sort((a, b) => (b.examFrequency * 0.4 - b.masteryScore * 0.6) - (a.examFrequency * 0.4 - a.masteryScore * 0.6))
                .slice(0, 5),
            );
          })
          .catch(() => undefined);
      }
    } catch {
      // 静默失败，显示空数据
    } finally {
      setIsLoading(false);
    }
  };

  const totalQuestions = practiceRecords.length;
  const correctCount = practiceRecords.filter(r => r.isCorrect).length;
  const correctRate = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const todayKey = getDateKey(Date.now());
  const todayCount = practiceRecords.filter(r => getDateKey(r.answeredAt) === todayKey).length;

  const subjectStats: SubjectStat[] = SUBJECTS.map(s => {
    // 记录里存的是中文名，直接用科目名匹配
    const subjectRecords = practiceRecords.filter(r => r.subject === s.name);
    return {
      subjectId: s.id,
      total: subjectRecords.length,
      correct: subjectRecords.filter(r => r.isCorrect).length,
    };
  }).filter(s => s.total > 0);

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      <div className="mb-1">
        <h1 className="text-h2" style={{ color: 'var(--color-ink)' }}>学习统计</h1>
        <p className="text-body-sm mt-1" style={{ color: 'var(--color-steel)' }}>追踪刷题数据，见证成长轨迹</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
        </div>
      ) : totalQuestions === 0 ? (
        /* 空状态：引导去刷题 */
        <div className="card-feature flex flex-col items-center justify-center py-16 gap-3">
          <BookOpen size={40} style={{ color: 'var(--color-steel)', opacity: 0.5 }} />
          <p className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>还没有学习数据</p>
          <p className="text-caption" style={{ color: 'var(--color-steel)' }}>去刷题中心完成第一道题，这里就会开始记录你的成长</p>
          <button
            onClick={() => navigate(ROUTES.PRACTICE)}
            className="btn-primary text-caption-bold flex items-center gap-1.5 mt-1"
          >
            去刷题 <ArrowRight size={13} />
          </button>
        </div>
      ) : (
        <>
          {/* ── Hero 核心指标带：正确率为最高视觉权重 ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-feature col-span-2 lg:col-span-1 flex items-center gap-4" style={{ padding: '20px' }}>
              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--card-tint-mint)' }}>
                <Target size={24} style={{ color: rateColor(correctRate) }} />
              </div>
              <div className="min-w-0">
                <p className="text-h2 leading-none tabular-nums" style={{ color: rateColor(correctRate) }}>{correctRate}<span className="text-h5">%</span></p>
                <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>
                  总正确率 · {correctCount}/{totalQuestions}
                </p>
              </div>
            </div>

            <MetricCard icon={<BarChart3 size={16} />} value={totalQuestions} label="已答题数" tint="var(--card-tint-sky)" color="var(--color-link-blue)" />
            <MetricCard icon={<Zap size={16} />} value={todayCount} label="今日刷题" tint="var(--card-tint-sky)" color="var(--color-primary)" />
            <MetricCard icon={<Flame size={16} />} value={streak > 0 ? `${streak} 天` : '—'} label="连续打卡" tint="var(--card-tint-rose)" color="var(--color-error)" />
          </div>

          {/* ── 快捷入口：突出项目重点功能，承接模块联动 ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <QuickLink icon={<Zap size={16} />} label="去刷题" desc="继续今日练习" tint="var(--card-tint-sky)" color="var(--color-primary)" onClick={() => navigate(ROUTES.PRACTICE)} />
            <QuickLink icon={<AlertTriangle size={16} />} label="错题复盘" desc="诊断错因 · 二轮弱项" tint="var(--card-tint-rose)" color="var(--color-error)" onClick={() => navigate(ROUTES.WRONG_NOTE_SUMMARY)} />
            <QuickLink icon={<Brain size={16} />} label="知识图谱" desc="掌握度与薄弱点" tint="var(--card-tint-lavender)" color="var(--color-primary)" onClick={() => navigate(ROUTES.KNOWLEDGE)} />
            <QuickLink icon={<BookOpen size={16} />} label="教材学习" desc="王道四科教材" tint="var(--card-tint-mint)" color="var(--color-success)" onClick={() => navigate(ROUTES.TEXTBOOK)} />
          </div>

          {/* ── 科目统计 + 薄弱知识点 ── */}
          <div className="grid lg:grid-cols-5 gap-4">
            <div className="card-feature lg:col-span-3">
              <h3 className="text-body-sm-medium mb-4 flex items-center gap-2" style={{ color: 'var(--color-ink)' }}>
                <Brain size={14} style={{ color: 'var(--color-primary)' }} />
                科目练习统计
              </h3>
              {subjectStats.length > 0 ? (
                <div className="space-y-3">
                  {subjectStats.map(stat => {
                    const subject = SUBJECTS.find(s => s.id === stat.subjectId);
                    const rate = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
                    return (
                      <div key={stat.subjectId} className="flex items-center gap-3">
                        <span className="text-body-sm w-24 truncate" style={{ color: 'var(--color-charcoal)' }}>
                          {subject?.name ?? stat.subjectId}
                        </span>
                        <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline-soft)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${rate}%`, backgroundColor: 'var(--color-primary)' }}
                          />
                        </div>
                        <span className="text-caption w-16 text-right tabular-nums" style={{ color: 'var(--color-steel)' }}>
                          {stat.correct}/{stat.total}
                        </span>
                        <span className="text-caption-bold w-10 text-right" style={{ color: rateColor(rate) }}>
                          {rate}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8" style={{ color: 'var(--color-steel)' }}>
                  <BookOpen size={32} className="mb-2 opacity-50" />
                  <p className="text-body-sm">暂无练习数据</p>
                  <p className="text-caption mt-1">去刷题中心开始练习吧</p>
                </div>
              )}
            </div>

            <div className="card-feature lg:col-span-2">
              <h3 className="text-body-sm-medium mb-4 flex items-center gap-2" style={{ color: 'var(--color-ink)' }}>
                <AlertTriangle size={14} style={{ color: 'var(--color-warning)' }} />
                薄弱知识点
              </h3>
              {weakNodes.length > 0 ? (
                <div className="space-y-2">
                  {weakNodes.map((n, idx) => (
                    <button
                      key={n.nodeId}
                      onClick={() => navigate(`/knowledge/${n.subject}`)}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg transition-colors hover:bg-[var(--color-surface)] text-left"
                      title="在知识图谱中查看"
                    >
                      <span className="text-caption-bold w-4 shrink-0" style={{ color: 'var(--color-steel)' }}>{idx + 1}</span>
                      <span className="text-body-sm flex-1 truncate" style={{ color: 'var(--color-ink)' }}>{n.label}</span>
                      {n.examFrequency > 0 && (
                        <span className="text-micro shrink-0 px-1.5 py-0.5 rounded-sm" style={{ color: 'var(--color-warning)', backgroundColor: 'var(--color-surface)' }}>
                          考频 {n.examFrequency}
                        </span>
                      )}
                      <span className="text-caption-bold shrink-0 tabular-nums" style={{ color: rateColor(n.masteryScore) }}>
                        {n.masteryScore}%
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 gap-1" style={{ color: 'var(--color-steel)' }}>
                  <Brain size={28} className="mb-1 opacity-50" />
                  <p className="text-caption">暂无薄弱知识点</p>
                  <p className="text-micro">继续保持，或去知识图谱查看掌握度</p>
                </div>
              )}
              {/* 联动：跳错题本重做 */}
              <button
                onClick={() => navigate(ROUTES.WRONG_NOTES)}
                className="mt-4 w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-caption-bold transition-colors hover:bg-[var(--color-surface)]"
                style={{ color: 'var(--color-error)' }}
              >
                <AlertTriangle size={12} /> 去错题本重做
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}