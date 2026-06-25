import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

import { usePracticeStore } from '@/store/usePracticeStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { useQuestionMarkStore } from '@/store/useQuestionMarkStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getAllSubjects, getAvailableChapters } from '@/data/questions';
import { db } from '@/lib/db';
import { getReviewPriorities } from '@/services/knowledgeGraphService';

import {
  BreakthroughHeader,
  PracticePreferenceBar,
  ResumePracticeCard,
  BreakthroughHero,
  TrainingActionCard,
  ChapterWeaknessList,
  SmartRecommendationPanel,
} from '@/components/breakthrough';
import type { PracticeRecord, LastSessionSnapshot } from '@/types';
import type { ChapterWeakness, RecommendationItem } from '@/components/breakthrough';

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const subjectNameMap: Record<string, string> = {
  'wangdao-structures': '数据结构',
  'wangdao-organization': '计算机组成原理',
  'wangdao-network': '计算机网络',
  'wangdao-os': '操作系统',
};

export const BreakthroughPage: React.FC = () => {
  const navigate = useNavigate();
  const store = usePracticeStore();
  const weaknessStore = useWrongNoteStore();
  const progressStore = useStudyProgressStore();
  const markStore = useQuestionMarkStore();
  const checkinStore = useCheckinStore();

  const [subject, setSubject] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [wrongCount, setWrongCount] = useState(0);
  const [recentRecords, setRecentRecords] = useState<PracticeRecord[]>([]);
  const [reviewPriorities, setReviewPriorities] = useState<{ chapter: string; subject: string; masteryScore: number; forgettingRate: number }[]>([]);
  const [bookmarkedCount, setBookmarkedCount] = useState(0);

  const subjects = useMemo(() => getAllSubjects().filter((s) => s.id.startsWith('wangdao-')), []);
  const chapters = useMemo(() => (subject ? getAvailableChapters(subject) : []), [subject]);
  const subjectName = subjectNameMap[subject] || subject;

  useEffect(() => {
    const all = getAllSubjects().filter((s) => s.id.startsWith('wangdao-'));
    if (all.length > 0 && !subject) setSubject(all[0].id);
    progressStore.fetchAll();
    weaknessStore.fetchPlans();
    markStore.fetchAll();
    const userId = useAuthStore.getState().currentUser?.id || 'main';
    checkinStore.loadCheckins(userId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  useEffect(() => {
    const userId = useAuthStore.getState().currentUser?.id || 'main';
    const count = markStore.marks.filter((m) => m.userId === userId && m.type === 'bookmark' && (!subject || m.subject === subjectName)).length;
    setBookmarkedCount(count);
  }, [markStore.marks, subject, subjectName]);

  const todayCheckin = checkinStore.getCheckinDay(getTodayStr());
  const todayPracticed = todayCheckin?.questionCount || 0;
  const dailyGoal = useAuthStore.getState().currentUser?.profile?.dailyGoalCount || 20;
  const streak = checkinStore.currentStreak;

  const progress = progressStore.getProgress(subject);
  const mockScores = progress?.mockExamScores || [];

  const accuracyStats = useMemo(() => {
    if (recentRecords.length === 0) return { total: 0, correct: 0, rate: 0 };
    const correct = recentRecords.filter((r) => r.isCorrect).length;
    return { total: recentRecords.length, correct, rate: Math.round((correct / recentRecords.length) * 100) };
  }, [recentRecords]);

  const chapterAccuracy = useMemo(() => {
    if (recentRecords.length === 0) return [] as ChapterWeakness[];
    const map = new Map<string, { total: number; correct: number }>();
    recentRecords.forEach((r) => {
      const key = r.chapter || '未分类';
      const entry = map.get(key) || { total: 0, correct: 0 };
      entry.total++;
      if (r.isCorrect) entry.correct++;
      map.set(key, entry);
    });
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, correct: v.correct, total: v.total }))
      .sort((a, b) => a.correct / a.total - b.correct / b.total)
      .slice(0, 6);
  }, [recentRecords]);

  const recommendedChapters = useMemo(() => {
    return chapterAccuracy
      .filter((c) => c.total > 0 && c.correct / c.total < 0.5)
      .map((c) => c.name);
  }, [chapterAccuracy]);

  const weakSpotCount = useMemo(
    () => weaknessStore.getPlansBySubject(subjectName).filter((p) => p.phase !== 'mastered').length,
    [subjectName, weaknessStore],
  );

  const recommendations = useMemo<RecommendationItem[]>(() => {
    return reviewPriorities
      .filter((rp) => rp.subject === subjectName)
      .map((rp) => ({
        nodeName: rp.chapter,
        masteryScore: rp.masteryScore,
        recommendedCount: Math.max(3, Math.round((100 - rp.masteryScore) / 20)),
      }))
      .slice(0, 5);
  }, [reviewPriorities, subjectName]);

  const handleStartChapter = async () => {
    await store.startChapterPractice(subject, chapterId || 'all');
    if (usePracticeStore.getState().mode) navigate('/practice');
  };

  const handleStartWrong = async () => {
    const ok = await store.startWrongQuestionPractice(subjectName);
    if (ok) navigate('/practice');
    else toast.error('该科目暂无可重做的错题');
  };

  const handleStartWeakSpot = async () => {
    await store.startWeakSpotPractice(subjectName);
    if (usePracticeStore.getState().mode) navigate('/practice');
  };

  const handleStartBookmarked = async () => {
    await store.startBookmarkedPractice(subjectName);
    if (usePracticeStore.getState().mode) navigate('/practice');
  };

  const handleResume = async () => {
    await store.restoreLastSession();
    if (usePracticeStore.getState().mode) navigate('/practice');
  };

  const handleAbandon = () => {
    store.clearLastSession();
  };

  if (!subject) return null;

  const accuracyRate = accuracyStats.rate;
  const accuracyColor = accuracyRate >= 85 ? 'var(--color-data-good)'
    : accuracyRate >= 70 ? 'var(--color-data-normal)'
    : accuracyRate >= 50 ? 'var(--color-data-caution)'
    : accuracyRate >= 30 ? 'var(--color-data-warning)'
    : 'var(--color-data-critical)';

  return (
    <div className="max-w-[1160px] mx-auto grid gap-7 lg:grid-cols-[1fr_260px] items-start">
      {/* ====== 主列 ====== */}
      <div className="flex flex-col gap-[18px] min-w-0">
        <BreakthroughHeader
          todayPracticed={todayPracticed}
          dailyGoal={dailyGoal}
          streak={streak}
        />

        <PracticePreferenceBar
          subjects={subjects}
          activeSubject={subject}
          onSubjectChange={(id) => { setSubject(id); setChapterId(''); }}
          activeChapter={chapterId}
          chapters={chapters}
          onChapterChange={setChapterId}
        />

        {store.lastSession && (
          <ResumePracticeCard
            session={store.lastSession as LastSessionSnapshot}
            subjectName={subjectNameMap[store.lastSession.subject || ''] || store.lastSession.subject || '未知科目'}
            onResume={handleResume}
            onAbandon={handleAbandon}
          />
        )}

        <BreakthroughHero
          subjectName={subjectName}
          recommendedChapters={recommendedChapters}
          wrongCount={wrongCount}
          onStart={handleStartChapter}
        />

        {/* 数据指标行：3 卡 */}
        <div className="grid grid-cols-3 gap-3.5">
          <div className="rounded-[14px] p-[18px]" style={{ background: 'var(--color-surface-soft)' }}>
            <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--color-steel)' }}>待巩固错题</div>
            <div className="text-[28px] font-extrabold leading-none mb-1.5 font-mono" style={{ color: 'var(--color-error)' }}>{wrongCount}</div>
            <div className="text-[11px]" style={{ color: 'var(--color-muted)' }}>需要重做的错题</div>
          </div>
          <div className="rounded-[14px] p-[18px]" style={{ background: 'var(--color-surface-soft)' }}>
            <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--color-steel)' }}>薄弱知识点</div>
            <div className="text-[28px] font-extrabold leading-none mb-1.5 font-mono" style={{ color: weakSpotCount > 0 ? 'var(--color-warning)' : 'var(--color-muted)' }}>{weakSpotCount}</div>
            <div className="text-[11px]" style={{ color: 'var(--color-muted)' }}>{weakSpotCount > 0 ? '建议针对性练习' : '完成练习后生成'}</div>
          </div>
          <div className="rounded-[14px] p-[18px]" style={{ background: 'var(--color-surface-soft)' }}>
            <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--color-steel)' }}>模拟考试</div>
            <div className="text-[28px] font-extrabold leading-none mb-1.5 font-mono" style={{ color: mockScores.length > 0 ? 'var(--color-primary)' : 'var(--color-muted)' }}>{mockScores.length}</div>
            <div className="text-[11px]" style={{ color: 'var(--color-muted)' }}>{mockScores.length > 0 ? '已完成次数' : '完成一次模拟'}</div>
          </div>
        </div>

        {/* 核心训练 section */}
        <div className="rounded-[18px] p-6" style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between mb-[18px]">
            <span className="text-sm font-extrabold" style={{ color: 'var(--color-ink)' }}>核心训练</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <TrainingActionCard
              action={{
                id: 'wrong',
                icon: 'wrong' as const,
                title: '错题重做',
                badge: wrongCount > 0 ? `${wrongCount}` : undefined,
                badgeColor: 'var(--color-error)',
                description: '优先练习最近出错的题目，巩固薄弱基础。',
                buttonText: '开始重做',
                buttonVariant: 'primary' as const,
                onClick: handleStartWrong,
              }}
            />
            <TrainingActionCard
              action={{
                id: 'weak',
                icon: 'weak' as const,
                title: '二轮复习',
                badge: weakSpotCount > 0 ? `${weakSpotCount}` : undefined,
                badgeColor: 'var(--color-primary)',
                description: weakSpotCount > 0 ? '基于薄弱知识点生成针对性练习计划。' : '暂无弱项数据。完成章节练习后自动生成。',
                buttonText: weakSpotCount > 0 ? '开始弱项突破' : '去练习',
                buttonVariant: 'secondary' as const,
                onClick: handleStartWeakSpot,
              }}
            />
            <TrainingActionCard
              action={{
                id: 'bookmark',
                icon: 'bookmark' as const,
                title: '标记复盘',
                badge: bookmarkedCount > 0 ? `${bookmarkedCount}` : undefined,
                badgeColor: 'var(--color-success)',
                description: '复习收藏标记的重点题目，形成刷题-标记-复盘闭环。',
                buttonText: '查看标记',
                buttonVariant: 'secondary' as const,
                onClick: handleStartBookmarked,
              }}
            />
          </div>
        </div>

        <ChapterWeaknessList items={chapterAccuracy} />

        {/* 近期表现 section */}
        <div className="rounded-[18px] p-6" style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-extrabold" style={{ color: 'var(--color-ink)' }}>近期表现</span>
          </div>
          <div className="flex items-center justify-between mb-4">
            <span className="text-[13px]" style={{ color: 'var(--color-steel)' }}>最近 {accuracyStats.total} 题正确率</span>
            <span className="text-xl font-extrabold font-mono" style={{ color: accuracyColor }}>{accuracyRate}%</span>
          </div>
          {accuracyStats.total > 0 ? (
            <div className="flex items-end gap-1.5 h-[50px]">
              {recentRecords.slice(0, 14).reverse().map((r, i) => {
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-t-[3px] min-h-[4px]"
                    style={{
                      height: `${r.isCorrect ? 60 : 25}%`,
                      background: r.isCorrect ? 'var(--color-success-soft)' : 'var(--color-error)',
                      opacity: r.isCorrect ? 0.6 : 1,
                    }}
                  />
                );
              })}
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--color-muted)' }}>暂无近期练习数据</p>
          )}
        </div>
      </div>

      {/* ====== 侧栏（sticky） ====== */}
      <div className="hidden lg:block">
        <div className="sticky top-6 flex flex-col gap-4">
          <SmartRecommendationPanel
            items={recommendations}
            onPractice={async (nodeName) => {
              await store.startChapterPractice(subject, nodeName);
              if (usePracticeStore.getState().mode) navigate('/practice');
            }}
            onViewFullGraph={() => navigate('/knowledge')}
          />

          {/* 学习记录卡 */}
          <div
            className="rounded-[18px] p-[22px] relative overflow-hidden"
            style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}
          >
            <div className="text-sm font-extrabold mb-4" style={{ color: 'var(--color-ink)' }}>学习记录</div>
            <div className="flex flex-col">
              <div className="flex justify-between items-center text-xs py-2 border-b" style={{ color: 'var(--color-steel)', borderColor: 'var(--color-hairline)' }}>
                <span>本周练习</span>
                <span className="font-extrabold font-mono" style={{ color: 'var(--color-ink)' }}>{recentRecords.length} 题</span>
              </div>
              <div className="flex justify-between items-center text-xs py-2 border-b" style={{ color: 'var(--color-steel)', borderColor: 'var(--color-hairline)' }}>
                <span>连续打卡</span>
                <span className="font-extrabold font-mono" style={{ color: 'var(--color-ink)' }}>{streak} 天</span>
              </div>
              <div className="flex justify-between items-center text-xs py-2" style={{ color: 'var(--color-steel)' }}>
                <span>总正确率</span>
                <span className="font-extrabold font-mono" style={{ color: accuracyStats.total > 0 ? accuracyColor : 'var(--color-muted)' }}>
                  {accuracyStats.total > 0 ? `${accuracyRate}%` : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
