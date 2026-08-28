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
    const first = all[0];
    if (all.length > 0 && !subject && first) setSubject(first.id);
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
    getReviewPriorities(userId, 6).then(setReviewPriorities).catch(() => undefined);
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
    <div className="max-w-[1200px] mx-auto">
      {/* 页头：标题旁像素装饰 */}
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

      {/* Hero 横幅：像素卡片 + 主色左条 */}
      <div
        className="relative pixel-card pixel-card-accent px-6 py-6 flex items-center justify-between gap-6 mb-5"
      >
        <span className="pixel-deco pixel-deco-star" style={{ top: 8, right: 12 }} />
        <div className="min-w-0">
          <span className="pixel-badge pixel-badge-primary mb-2">
            {recommendedChapters.length > 0 ? '薄弱预警' : '今日推荐'}
          </span>
          <h2 className="text-xl font-bold mb-1.5" style={{ color: 'var(--color-primary-deep)' }}>
            {recommendedChapters.length > 0
              ? `优先突破：${recommendedChapters.slice(0, 2).join('、')}`
              : `开始 ${subjectName} 练习`}
          </h2>
          <p className="text-sm m-0" style={{ color: 'var(--color-steel)' }}>
            {recommendedChapters.length > 0
              ? `基于 ${wrongCount} 道错题分析，${recommendedChapters[0]} 正确率低于 50%，建议今日完成针对性练习。`
              : '完成今日目标，持续提升薄弱知识点掌握度。'}
          </p>
        </div>
        <button onClick={handleStartChapter} className="pixel-btn pixel-btn-primary shrink-0">
          开始今日突破 ➔
        </button>
      </div>

      {/* 中间数据条：像素卡片，竖虚线分隔 */}
      <div className="pixel-card flex gap-8 px-5 py-5 mb-5">
        <div className="flex-1" style={{ borderRight: '2px dashed var(--color-hairline-soft)' }}>
          <span className="block text-xs mb-1" style={{ color: 'var(--color-muted)' }}>待巩固错题</span>
          <strong className="text-xl" style={{ color: 'var(--color-error)' }}>{wrongCount}</strong>
          <span className="block text-xs mt-1" style={{ color: 'var(--color-muted)' }}>需要重做的错题</span>
        </div>
        <div className="flex-1" style={{ borderRight: '2px dashed var(--color-hairline-soft)' }}>
          <span className="block text-xs mb-1" style={{ color: 'var(--color-muted)' }}>薄弱知识点</span>
          <strong className="text-xl" style={{ color: 'var(--color-ink)' }}>{weakSpotCount}</strong>
          <span className="block text-xs mt-1" style={{ color: 'var(--color-muted)' }}>{weakSpotCount > 0 ? '建议针对性练习' : '完成练习后生成'}</span>
        </div>
        <div className="flex-1">
          <span className="block text-xs mb-1" style={{ color: 'var(--color-muted)' }}>模拟考试</span>
          <strong className="text-xl" style={{ color: 'var(--color-ink)' }}>{mockScores.length}</strong>
          <span className="block text-xs mt-1" style={{ color: 'var(--color-muted)' }}>{mockScores.length > 0 ? '已完成次数' : '完成一次模拟'}</span>
        </div>
      </div>

      {/* 下方布局：核心训练 + 右侧学习记录 */}
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr] items-start">
        {/* 左侧：核心训练 */}
        <div className="pixel-card p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-base font-bold" style={{ color: 'var(--color-ink)' }}>核心训练</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                description: weakSpotCount > 0 ? '基于薄弱知识点生成针对性练习计划。' : '暂无薄弱数据。完成章节练习后自动生成。',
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

          <ChapterWeaknessList items={chapterAccuracy} />
        </div>

        {/* 右侧：学习记录 + 智能推荐 */}
        <div className="flex flex-col gap-5">
          <div className="pixel-card p-5">
            <div className="text-base font-bold mb-3" style={{ color: 'var(--color-ink)' }}>学习记录</div>
            <div className="flex justify-between items-center text-[13px] mb-3">
              <span style={{ color: 'var(--color-muted)' }}>本周练习</span>
              <strong style={{ color: 'var(--color-ink)' }}>{recentRecords.length} 题</strong>
            </div>
            <hr className="pixel-divider-dotted" />
            <div className="flex justify-between items-center text-[13px] mb-3">
              <span style={{ color: 'var(--color-muted)' }}>连续打卡</span>
              <strong style={{ color: 'var(--color-ink)' }}>{streak} 天</strong>
            </div>
            <hr className="pixel-divider-dotted" />
            <div className="flex justify-between items-center text-[13px]">
              <span style={{ color: 'var(--color-muted)' }}>总正确率</span>
              <strong style={{ color: accuracyStats.total > 0 ? accuracyColor : 'var(--color-muted)' }}>
                {accuracyStats.total > 0 ? `${accuracyRate}%` : '—'}
              </strong>
            </div>
          </div>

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
