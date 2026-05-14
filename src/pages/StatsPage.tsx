import { useEffect, useState } from 'react';
import { BarChart3, Target, BookOpen, Brain, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { db } from '../lib/db';
import { SUBJECTS } from '../data/knowledgeBase';
import type { PracticeRecord } from '../types';

const DAYS = 7;

function getDateKey(ts: number): string {
  return new Date(ts).toISOString().split('T')[0];
}

function getLastNDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().split('T')[0]);
  }
  return days;
}

interface SubjectStat {
  subjectId: string;
  total: number;
  correct: number;
}

export function StatsPage() {
  const [practiceRecords, setPracticeRecords] = useState<PracticeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const practice = await db.practiceRecords.orderBy('answeredAt').reverse().toArray() as PracticeRecord[];
      setPracticeRecords(practice);
    } catch {
      // 静默失败，显示空数据
    } finally {
      setIsLoading(false);
    }
  };

  const totalQuestions = practiceRecords.length;
  const correctCount = practiceRecords.filter(r => r.isCorrect).length;
  const wrongCount = totalQuestions - correctCount;
  const correctRate = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const last7Days = getLastNDays(DAYS);
  const dailyActivity = last7Days.map(dateKey => {
    const dayPractice = practiceRecords
      .filter(r => getDateKey(r.answeredAt) === dateKey);
    const dayTotal = dayPractice.length;
    const dayCorrect = dayPractice.filter(r => r.isCorrect).length;
    const dayWrong = dayTotal - dayCorrect;
    return {
      date: dateKey.slice(5),
      correct: dayCorrect,
      wrong: dayWrong,
    };
  });

  const subjectStats: SubjectStat[] = SUBJECTS.map(s => {
    const subjectRecords = practiceRecords.filter(r => r.subject === s.id);
    return {
      subjectId: s.id,
      total: subjectRecords.length,
      correct: subjectRecords.filter(r => r.isCorrect).length,
    };
  }).filter(s => s.total > 0);

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3 pb-1">
        <div className="w-10 h-10 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--color-primary)' }}>
          <BarChart3 size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-h3" style={{ color: 'var(--color-ink)' }}>学习统计</h1>
          <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>追踪刷题数据，见证成长轨迹</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="card-feature" style={{ padding: '20px' }}>
              <div className="w-9 h-9 rounded-md flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}>
                <Target size={16} />
              </div>
              <p className="text-h3" style={{ color: 'var(--color-ink)' }}>{totalQuestions}</p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>已答题数</p>
            </div>

            <div className="card-feature" style={{ padding: '20px' }}>
              <div className="w-9 h-9 rounded-md flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }}>
                <BarChart3 size={16} />
              </div>
              <p className="text-h3" style={{ color: correctRate >= 60 ? 'var(--color-success)' : correctRate >= 40 ? 'var(--color-warning)' : 'var(--color-error)' }}>
                {correctRate}%
              </p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>正确率</p>
            </div>

            <div className="card-feature" style={{ padding: '20px' }}>
              <div className="w-9 h-9 rounded-md flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}>
                <AlertTriangle size={16} />
              </div>
              <p className="text-h3" style={{ color: 'var(--color-ink)' }}>{wrongCount}</p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>累计错题</p>
            </div>
          </div>

          <div className="card-feature">
            <h3 className="text-body-sm-medium mb-4 flex items-center gap-2" style={{ color: 'var(--color-ink)' }}>
              <BarChart3 size={14} style={{ color: 'var(--color-primary)' }} />
              近 7 天刷题活动
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyActivity} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: '8px',
                      fontSize: '13px',
                    }}
                  />
                  <Bar dataKey="correct" name="正确" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="wrong" name="错误" fill="var(--color-error)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card-feature">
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
                      <span className="text-caption-bold w-10 text-right" style={{
                        color: rate >= 60 ? 'var(--color-success)' : rate >= 40 ? 'var(--color-warning)' : 'var(--color-error)'
                      }}>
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
        </>
      )}
    </div>
  );
}
