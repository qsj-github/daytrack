import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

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
  CompactStatRow,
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
    await store.startWrongQuestionPractice(subjectName);
    if (usePracticeStore.getState().mode) navigate('/practice');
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

  const stats = useMemo(() => {
    return [
      { label: '错题总数', value: wrongCount },
      { label: '薄弱知识点', value: weakSpotCount },
      { label: '模拟考试次数', value: mockScores.length },
      { label: '近期正确率', value: `${accuracyStats.rate}%`, change: accuracyStats.total > 0 ? `近 ${accuracyStats.total} 题` : undefined },
    ];
  }, [wrongCount, weakSpotCount, mockScores.length, accuracyStats]);

  if (!subject) return null;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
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

      <CompactStatRow stats={stats} />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="space-y-5">
          <div className="bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-2xl p-6">
            <h2 className="text-sm font-black text-[var(--color-ink)] mb-4">核心训练</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  id: 'wrong',
                  icon: '🔥',
                  iconBg: 'var(--card-tint-rose)',
                  title: '错题重做',
                  badge: wrongCount > 0 ? `${wrongCount}` : undefined,
                  badgeColor: 'var(--color-error)',
                  description: '针对近期错题进行集中突破，快速补齐知识漏洞。',
                  buttonText: '开始错题重做',
                  buttonVariant: 'primary' as const,
                  onClick: handleStartWrong,
                },
                {
                  id: 'weak',
                  icon: '🎯',
                  iconBg: 'var(--card-tint-lavender)',
                  title: '二轮复习',
                  badge: weakSpotCount > 0 ? `${weakSpotCount}` : undefined,
                  badgeColor: 'var(--color-primary)',
                  description: '基于薄弱知识点生成针对性练习计划。',
                  buttonText: '开始弱项突破',
                  buttonVariant: 'secondary' as const,
                  onClick: handleStartWeakSpot,
                },
                {
                  id: 'bookmark',
                  icon: '🚩',
                  iconBg: 'var(--card-tint-yellow)',
                  title: '标记题',
                  badge: bookmarkedCount > 0 ? `${bookmarkedCount}` : undefined,
                  badgeColor: 'var(--color-warning)',
                  description: '快速复习收藏和标记的题目，巩固重点难点。',
                  buttonText: '开始标记练习',
                  buttonVariant: 'secondary' as const,
                  onClick: handleStartBookmarked,
                },
                {
                  id: 'mock',
                  icon: '⏱️',
                  iconBg: 'var(--card-tint-mint)',
                  title: '模拟考试',
                  description: '全真随机组卷，计时评分，检验综合应试能力。',
                  buttonText: '进入模拟考试',
                  buttonVariant: 'secondary' as const,
                  onClick: () => navigate('/mock-exam'),
                },
              ].map((action) => (
                <TrainingActionCard key={action.id} action={action} />
              ))}
            </div>
          </div>

          <ChapterWeaknessList items={chapterAccuracy} />
        </div>

        <div className="space-y-5">
          <SmartRecommendationPanel
            items={recommendations}
            onPractice={async (nodeName) => {
              await store.startChapterPractice(subject, nodeName);
              if (usePracticeStore.getState().mode) navigate('/practice');
            }}
            onViewFullGraph={() => navigate('/knowledge')}
          />
        </div>
      </div>
    </div>
  );
};
