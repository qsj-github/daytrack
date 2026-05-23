import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BookOpen, Brain, TrendingUp,
  AlertTriangle, RotateCcw, BarChart3, Clock, Target, Timer, BookMarked, CheckCircle2,
  Flag, Bookmark, Eye, ChevronLeft, ChevronRight, Flame, Zap,
} from 'lucide-react';
import { usePracticeStore } from '../store/usePracticeStore';
import { useWeaknessStore } from '../store/useWeaknessStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useStudyProgressStore } from '../store/useStudyProgressStore';
import { useQuestionMarkStore } from '../store/useQuestionMarkStore';
import { PracticeCard } from '../components/PracticeCard';
import { PageCover } from '../components/PageCover';
import { getAvailableChapters, getAllSubjects, getTextbookQuestions } from '../data/questions';
import { getCachedExplanation, getOrGenerateExplanation } from '../services/aiExplanationService';
import { db } from '../lib/db';
import type { AiExplanation, PracticeQuestion } from '../types';
import { HeroSection } from '../components/HeroSection';
import { ProgressRingCard } from '../components/ProgressRingCard';
import { BentoActionCard } from '../components/BentoActionCard';
import { ContinueLearningBar } from '../components/ContinueLearningBar';
import { KnowledgeMap } from '../components/KnowledgeMap';
import { MockExamTrend } from '../components/MockExamTrend';

const ROUND_LABEL: Record<string, { icon: string; label: string; color: string; bgColor: string }> = {
  round1: { icon: '📖', label: '一轮复习', color: 'var(--color-link-blue)', bgColor: 'var(--card-tint-sky)' },
  round2: { icon: '🎯', label: '二轮突破', color: 'var(--color-primary)', bgColor: 'var(--card-tint-lavender)' },
  'mock-exam': { icon: '⏱️', label: '模拟考试', color: 'var(--color-error)', bgColor: 'var(--card-tint-rose)' },
};

const TYPE_LABEL: Record<string, string> = {
  'single-choice': '单选题',
  'multi-choice': '多选题',
  'choice': '选择题',
  'judgment': '判断题',
  'fill-blank': '填空题',
  'short-answer': '简答题',
  'essay': '论述题',
  'reading-comp': '阅读理解',
  'math-problem': '计算题',
};

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 按题型分组并返回 {label, questions, startIndex}[] */
function groupByType(questions: PracticeQuestion[]) {
  const groups: { label: string; type: string; items: { question: PracticeQuestion; index: number }[] }[] = [];
  const map = new Map<string, { question: PracticeQuestion; index: number }[]>();

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const t = q.type || 'single-choice';
    if (!map.has(t)) map.set(t, []);
    map.get(t)!.push({ question: q, index: i });
  }

  // 保持固定顺序
  const order = ['single-choice', 'multi-choice', 'choice', 'judgment', 'fill-blank', 'short-answer', 'essay', 'reading-comp', 'math-problem'];
  for (const t of order) {
    const items = map.get(t);
    if (items && items.length > 0) {
      groups.push({ label: TYPE_LABEL[t] || t, type: t, items });
    }
  }
  // catch remaining
  for (const [t, items] of map) {
    if (!order.includes(t)) {
      groups.push({ label: TYPE_LABEL[t] || t, type: t, items });
    }
  }
  return groups;
}

// ==================== 题号导航网格 ====================
function QuestionNavGrid({
  questions,
  currentIndex,
  results,
  bookmarks,
  markedQuestions,
  onGoTo,
}: {
  questions: PracticeQuestion[];
  currentIndex: number;
  results: Record<string, { isCorrect: boolean }>;
  bookmarks: Set<string>;
  markedQuestions: Set<string>;
  onGoTo: (index: number) => void;
}) {
  const groups = useMemo(() => groupByType(questions), [questions]);

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.type}>
          <p className="text-caption-bold mb-2" style={{ color: 'var(--color-steel)' }}>
            {group.label} {String(group.items[0].index + 1).padStart(2, '0')}-{String(group.items[group.items.length - 1].index + 1).padStart(2, '0')}
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {group.items.map(({ question, index }) => {
              const answered = !!results[question.id];
              const isCurrent = index === currentIndex;
              const isMarked = markedQuestions.has(question.id);
              const isBookmarked = bookmarks.has(question.id);

              let bg = 'var(--color-hairline-soft)';
              let textColor = 'var(--color-steel)';
              let borderColor = 'transparent';

              if (isCurrent) {
                bg = 'var(--color-primary)';
                textColor = 'var(--color-on-dark)';
              } else if (answered) {
                bg = 'var(--card-tint-mint)';
                textColor = 'var(--color-success)';
              }

              if (isMarked) borderColor = 'var(--color-error)';
              if (isBookmarked) borderColor = 'var(--color-primary)';

              return (
                <button
                  key={question.id}
                  onClick={() => onGoTo(index)}
                  className="relative w-9 h-9 rounded-md flex items-center justify-center text-caption-bold transition-all"
                  style={{ backgroundColor: bg, color: textColor, border: `2px solid ${borderColor}` }}
                >
                  {String(index + 1).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* 图例 */}
      <div className="pt-2 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
        <p className="text-micro mb-1.5" style={{ color: 'var(--color-steel)' }}>图例</p>
        <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-micro" style={{ color: 'var(--color-steel)' }}>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: 'var(--color-hairline-soft)' }} /> 未答
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: 'var(--card-tint-mint)' }} /> 已答
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm border-2" style={{ borderColor: 'var(--color-error)', backgroundColor: 'var(--color-hairline-soft)' }} /> 标记
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: 'var(--color-primary)' }} /> 当前
          </span>
        </div>
      </div>
    </div>
  );
}

// ==================== 答题统计面板 ====================
function StatsPanel({
  questions,
  results,
  markedQuestions,
  onEndPractice,
  isExam,
}: {
  questions: PracticeQuestion[];
  results: Record<string, { isCorrect: boolean }>;
  markedQuestions: Set<string>;
  onEndPractice: () => void;
  isExam: boolean;
}) {
  const answered = questions.filter((q) => !!results[q.id]).length;
  const unanswered = questions.length - answered;
  const marked = questions.filter((q) => markedQuestions.has(q.id)).length;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-body-sm-medium mb-3" style={{ color: 'var(--color-ink)' }}>答题统计</p>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>已答</span>
            <span className="text-caption-bold" style={{ color: 'var(--color-success)' }}>{answered} 题</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>未答</span>
            <span className="text-caption-bold" style={{ color: 'var(--color-ink)' }}>{unanswered} 题</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>标记</span>
            <span className="text-caption-bold" style={{ color: 'var(--color-error)' }}>{marked} 题</span>
          </div>
        </div>
      </div>

      <button
        onClick={onEndPractice}
        className="btn-primary w-full !justify-center"
        style={{ backgroundColor: isExam ? 'var(--color-error)' : 'var(--color-primary)' }}
      >
        {isExam ? '提交试卷' : '结束练习'}
      </button>
    </div>
  );
}

// ==================== 主组件 ====================
export function PracticePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const store = usePracticeStore();
  const progressStore = useStudyProgressStore();
  const weaknessStore = useWeaknessStore();
  const questionMarkStore = useQuestionMarkStore();

  const [subject, setSubject] = useState('');
  const [selectedChapter, setSelectedChapter] = useState('');
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);
  const [isExplanationLoading, setIsExplanationLoading] = useState(false);
  const [wrongCount, setWrongCount] = useState(0);
  const [weakSpotCount, setWeakSpotCount] = useState(0);
  const [showExplanation, setShowExplanation] = useState(false);

  useEffect(() => {
    const all = getAllSubjects();
    setSubjects(all);
    progressStore.fetchAll();
    questionMarkStore.fetchAll();

    const urlSubject = searchParams.get('subject');
    const urlChapter = searchParams.get('chapter');

    if (urlSubject && urlChapter && all.length > 0) {
      setSubject(urlSubject);
      setSelectedChapter(urlChapter);
      store.startChapterPractice(urlSubject, urlChapter);
      setSearchParams({});
      return;
    }

    if (subject === '' && all.length > 0) setSubject(all[0].id);
  }, []);

  useEffect(() => {
    if (!subject) return;
    const userId = 'main';
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subject)
      .count()
      .then(setWrongCount);

    setWeakSpotCount(weaknessStore.getPlansBySubject(subject).filter((p) => p.phase !== 'mastered').length);
  }, [subject, progressStore.progressList, weaknessStore.plans]);

  const chapters = getAvailableChapters(subject);
  const progress = progressStore.getProgress(subject);
  const currentRound = progress?.currentRound || 'round1';

  const chapterQuestionsCount = (ch: string) => getTextbookQuestions(subject, ch).length;

  const triggerExplanation = useCallback(async (question: PracticeQuestion, userAnswer: string) => {
    setIsExplanationLoading(true);
    setAiExplanation(null);

    try {
      const cached = await getCachedExplanation(question.id);
      if (cached && cached.userAnswer === userAnswer) {
        setAiExplanation(cached);
        setIsExplanationLoading(false);
        return;
      }

      const { settings } = useSettingsStore.getState();
      if (!settings?.aiApiKey) {
        setIsExplanationLoading(false);
        return;
      }

      const exp = await getOrGenerateExplanation(question, settings);
      setAiExplanation(exp);
    } catch {
      // 静默降级
    } finally {
      setIsExplanationLoading(false);
    }
  }, []);

  const handleSubmitAnswer = async (questionId: string, answer: string) => {
    await store.submitAnswer(questionId, answer);

    const q = store.currentQuestion;
    const result = store.results[questionId];
    if (q && result && !result.isCorrect) {
      triggerExplanation(q, answer);
    }
  };

  useEffect(() => {
    const q = store.currentQuestion;
    if (!q) return;

    const result = store.results[q.id];
    setAiExplanation(null);
    setIsExplanationLoading(false);
    setShowExplanation(false);

    if (result && !result.isCorrect) {
      getCachedExplanation(q.id).then((cached) => {
        if (cached && cached.userAnswer === result.userAnswer) {
          setAiExplanation(cached);
        }
      });
    }
  }, [store.currentIndex, store.results]);

  const handleNext = () => store.nextQuestion();
  const handlePrev = () => store.prevQuestion();
  const handleRetry = () => store.reset();

  const isAnswered = store.currentQuestion ? !!store.results[store.currentQuestion.id] : false;
  const isExam = store.mode === 'exam';
  const q = store.currentQuestion;

  // ==================== 首页：Bento Dashboard ====================
  if (!store.mode) {
    const round = ROUND_LABEL[currentRound];
    const completedChapters = progress?.chaptersCompleted || [];
    const totalChapters = chapters.length;
    const completedCount = chapters.filter((ch) => completedChapters.includes(ch)).length;
    const roundProgress = totalChapters > 0 ? Math.round((completedCount / totalChapters) * 100) : 0;

    const mockScores = progress?.mockExamScores || [];
    const bestScore = mockScores.length > 0
      ? Math.max(...mockScores.map((s) => s.accuracy * 100))
      : null;
    const latestScore = mockScores.length > 0
      ? mockScores[mockScores.length - 1]
      : null;

    return (
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-5">
        {/* Hero 区：欢迎语 + 今日指标 */}
        <HeroSection subject={subject} subjects={subjects} onSubjectChange={setSubject} round={round} />

        {/* Bento 网格 */}
        <div className="grid grid-cols-12 gap-4">
          {/* 左侧：进度环卡片 */}
          <div className="col-span-4">
            <ProgressRingCard
              progress={roundProgress}
              completedCount={completedCount}
              totalChapters={totalChapters}
              currentRound={currentRound}
              onStartRound2={() => progressStore.startRound2(subject)}
              onResetProgress={() => progressStore.resetCompletedChapters(subject)}
              subject={subject}
              chapters={chapters}
              completedChapters={completedChapters}
            />
          </div>

          {/* 右侧：功能卡片 2x2 */}
          <div className="col-span-8 grid grid-cols-2 gap-4">
            <BentoActionCard
              icon={<BookMarked size={20} />}
              title="错题本"
              value={wrongCount}
              unit="道待复习"
              color="var(--color-error)"
              bgColor="var(--card-tint-rose)"
              disabled={wrongCount === 0}
              onClick={() => store.startWrongQuestionPractice(subject)}
            />
            <BentoActionCard
              icon={<Target size={20} />}
              title="补弱计划"
              value={weakSpotCount}
              unit="个漏洞"
              color="var(--color-primary)"
              bgColor="var(--card-tint-lavender)"
              disabled={weakSpotCount === 0}
              onClick={() => store.startWeakSpotPractice(subject)}
            />
            <BentoActionCard
              icon={<Clock size={20} />}
              title="模拟考试"
              valueLabel="408 全真"
              color="var(--color-charcoal)"
              bgColor="var(--card-tint-yellow)"
              disabled={false}
              onClick={() => store.startExamPractice(subject, 180)}
            />
            <BentoActionCard
              icon={<BarChart3 size={20} />}
              title="成绩趋势"
              valueLabel={bestScore !== null ? `最高 ${Math.round(bestScore)}%` : '暂无记录'}
              color="var(--color-link-blue)"
              bgColor="var(--card-tint-sky)"
              disabled={mockScores.length === 0}
              onClick={() => {}}
            />
          </div>
        </div>

        {/* 继续学习条 */}
        {completedCount > 0 && completedCount < totalChapters && (
          <ContinueLearningBar
            subject={subject}
            chapters={chapters}
            completedChapters={completedChapters}
            onContinue={(ch) => {
              setSelectedChapter(ch);
              store.startChapterPractice(subject, ch);
            }}
          />
        )}

        {/* 章节知识地图 */}
        <KnowledgeMap
          subject={subject}
          chapters={chapters}
          completedChapters={completedChapters}
          chapterQuestionsCount={chapterQuestionsCount}
          onStartChapter={(ch) => {
            setSelectedChapter(ch);
            store.startChapterPractice(subject, ch);
          }}
        />

        {/* 模拟考成绩趋势 */}
        {mockScores.length > 0 && (
          <MockExamTrend mockScores={mockScores} latestScore={latestScore} />
        )}

        {/* 收藏与标记 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="card-base !p-4">
            <div className="flex items-center gap-2 mb-3">
              <Bookmark size={16} style={{ color: 'var(--color-primary)' }} />
              <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>收藏题目</span>
              <span className="ml-auto text-caption-bold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
              >
                {questionMarkStore.getMarksByType('bookmark').length}
              </span>
            </div>
            {questionMarkStore.getMarksByType('bookmark').length > 0 ? (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {questionMarkStore.getMarksByType('bookmark').slice(0, 5).map((mark) => (
                  <div key={mark.id} className="flex items-center gap-2 text-caption truncate"
                    style={{ color: 'var(--color-steel)' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--color-primary)' }} />
                    <span className="truncate">{mark.subject} · {mark.chapter || '综合'}</span>
                  </div>
                ))}
                {questionMarkStore.getMarksByType('bookmark').length > 5 && (
                  <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    +{questionMarkStore.getMarksByType('bookmark').length - 5} 更多
                  </p>
                )}
              </div>
            ) : (
              <p className="text-caption" style={{ color: 'var(--color-steel)' }}>暂无收藏</p>
            )}
          </div>

          <div className="card-base !p-4">
            <div className="flex items-center gap-2 mb-3">
              <Flag size={16} style={{ color: 'var(--color-error)' }} />
              <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>标记题目</span>
              <span className="ml-auto text-caption-bold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}
              >
                {questionMarkStore.getMarksByType('marked').length}
              </span>
            </div>
            {questionMarkStore.getMarksByType('marked').length > 0 ? (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {questionMarkStore.getMarksByType('marked').slice(0, 5).map((mark) => (
                  <div key={mark.id} className="flex items-center gap-2 text-caption truncate"
                    style={{ color: 'var(--color-steel)' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--color-error)' }} />
                    <span className="truncate">{mark.subject} · {mark.chapter || '综合'}</span>
                  </div>
                ))}
                {questionMarkStore.getMarksByType('marked').length > 5 && (
                  <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    +{questionMarkStore.getMarksByType('marked').length - 5} 更多
                  </p>
                )}
              </div>
            ) : (
              <p className="text-caption" style={{ color: 'var(--color-steel)' }}>暂无标记</p>
            )}
          </div>
        </div>

        {/* 快捷入口 */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/wrong-note-summary')}
            className="card-base flex items-center gap-3 cursor-pointer transition-all hover:shadow-md"
            style={{ padding: '16px 20px' }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}
            >
              <AlertTriangle size={18} />
            </div>
            <div className="text-left">
              <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>错题基因分析</p>
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>AI 诊断知识漏洞</p>
            </div>
            <ArrowRight size={16} className="ml-auto" style={{ color: 'var(--color-slate)' }} />
          </button>

          <button
            onClick={() => navigate('/weakness')}
            className="card-base flex items-center gap-3 cursor-pointer transition-all hover:shadow-md"
            style={{ padding: '16px 20px' }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }}
            >
              <TrendingUp size={18} />
            </div>
            <div className="text-left">
              <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>补弱计划</p>
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>漏洞修复闭环追踪</p>
            </div>
            <ArrowRight size={16} className="ml-auto" style={{ color: 'var(--color-slate)' }} />
          </button>
        </div>
      </div>
    );
  }

  // ==================== 完成页 ====================
  if (store.isFinished) {
    const modeLabelMap: Record<string, string> = {
      chapter: '章节练习', exam: '模拟考试', 'wrong-questions': '错题重做', 'weak-spot': '二轮弱项',
    };
    const modeLabel = modeLabelMap[store.mode || ''] || '练习';
    const correctCount = store.results ? Object.values(store.results).filter((r) => r.isCorrect).length : 0;
    const totalCount = Object.keys(store.results).length;

    return (
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <button onClick={handleRetry} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
            <ArrowLeft size={16} />
          </button>
          <span className="text-body-sm-medium" style={{ color: 'var(--color-steel)' }}>{modeLabel}</span>
        </div>

        <div className="card-feature text-center">
          <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            <BarChart3 size={28} className="text-white" />
          </div>

          <h2 className="text-h4 mb-2" style={{ color: 'var(--color-ink)' }}>练习完成！</h2>
          <p className="text-body-sm mb-6" style={{ color: 'var(--color-steel)' }}>以下是你的答题统计</p>

          <div className="flex items-center justify-center gap-8 mb-6">
            <StatDisplay value={totalCount} label="总题数" />
            <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
            <StatDisplay value={correctCount} label="正确" color="var(--color-success)" />
            <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
            <StatDisplay value={totalCount - correctCount} label="错误" color="var(--color-error)" />
          </div>

          {store.mode === 'exam' && store.examElapsed > 0 && (
            <p className="text-caption mb-4" style={{ color: 'var(--color-steel)' }}>
              用时 {formatTime(store.examElapsed)}
            </p>
          )}

          <div className="flex items-center justify-center gap-3">
            <button onClick={handleRetry} className="btn-secondary">
              <RotateCcw size={14} /> 重新来
            </button>
            <button onClick={() => navigate('/wrong-note-summary')} className="btn-primary">
              查看错题分析
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 答题中：三栏布局 ====================
  if (q) {
    const total = store.questions.length;
    const current = store.currentIndex + 1;
    const modeLabelMap: Record<string, string> = {
      chapter: '章节练习', exam: '模拟考试', 'wrong-questions': '错题重做', 'weak-spot': '二轮弱项',
    };
    const modeLabel = modeLabelMap[store.mode || ''] || '练习';
    const timeLeft = store.examTimeLimit * 60 - store.examElapsed;
    const timeUrgent = isExam && timeLeft < 300;
    const isBookmarked = store.bookmarks.has(q.id);
    const isMarked = store.markedQuestions.has(q.id);
    const isCorrect = isAnswered && store.results[q.id]?.isCorrect;
    const currentQuestionLabel = `[${TYPE_LABEL[q.type] || '题目'}] 第 ${String(current).padStart(2, '0')} 题 / 共 ${total} 题`;

    return (
      <div className="flex flex-col h-[calc(100vh-64px)]">
        {/* 顶栏 */}
        <div className="flex items-center justify-between px-4 py-2 border-b shrink-0" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}>
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
              <ArrowLeft size={16} />
            </button>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
              {isExam ? `${store.subject} 模拟考试` : `${modeLabel} · ${store.subject || ''}`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {isExam && (
              <div
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md tabular-nums"
                style={{
                  backgroundColor: timeUrgent ? 'var(--card-tint-rose)' : 'var(--card-tint-yellow)',
                  color: timeUrgent ? 'var(--color-error)' : 'var(--color-charcoal)',
                }}
              >
                <Timer size={14} />
                <span className="text-caption-bold">{formatTime(timeLeft)}</span>
              </div>
            )}
            {isExam && (
              <button
                onClick={() => store.forceSubmit()}
                className="btn-primary !py-1.5 !px-3 text-caption-bold"
                style={{ backgroundColor: 'var(--color-error)' }}
              >
                交 卷
              </button>
            )}
          </div>
        </div>

        {/* 三栏主体 */}
        <div className="flex flex-1 overflow-hidden">
          {/* 左栏：题号导航 */}
          <div className="w-56 shrink-0 border-r overflow-y-auto p-4" style={{ borderColor: 'var(--color-hairline)' }}>
            <QuestionNavGrid
              questions={store.questions}
              currentIndex={store.currentIndex}
              results={store.results}
              bookmarks={store.bookmarks}
              markedQuestions={store.markedQuestions}
              onGoTo={(i) => store.goToQuestion(i)}
            />
          </div>

          {/* 中栏：题目内容 */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-2xl mx-auto">
              <div className="mb-4">
                <span className="text-caption-bold" style={{ color: 'var(--color-primary)' }}>
                  {currentQuestionLabel}
                </span>
              </div>

              <PracticeCard
                question={q}
                onAnswer={handleSubmitAnswer}
                isAnswered={isAnswered}
                userAnswer={store.results[q.id]?.userAnswer}
                aiExplanation={aiExplanation}
                isExplanationLoading={isExplanationLoading}
                onRequestExplanation={() => {
                  if (q && store.results[q.id]) {
                    triggerExplanation(q, store.results[q.id].userAnswer);
                  }
                }}
              />
            </div>
          </div>

          {/* 右栏：统计 + 知识点 */}
          <div className="w-56 shrink-0 border-l overflow-y-auto p-4" style={{ borderColor: 'var(--color-hairline)' }}>
            <StatsPanel
              questions={store.questions}
              results={store.results}
              markedQuestions={store.markedQuestions}
              onEndPractice={() => isExam ? store.forceSubmit() : store.finishPractice()}
              isExam={isExam}
            />

            {/* 知识点 */}
            {q.nodeId && (
              <div className="mt-6 pt-4 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
                <p className="text-caption-bold mb-2" style={{ color: 'var(--color-steel)' }}>本题知识点</p>
                <div className="flex flex-wrap gap-1.5">
                  {q.chapter && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-micro"
                      style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
                    >
                      {q.chapter}
                    </span>
                  )}
                  {q.nodeId && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-micro"
                      style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
                    >
                      {q.nodeId}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="flex items-center justify-between px-6 py-3 border-t shrink-0" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}>
          <button
            onClick={handlePrev}
            disabled={store.currentIndex === 0}
            className="btn-secondary !py-2"
            style={{ opacity: store.currentIndex === 0 ? 0.4 : 1 }}
          >
            <ChevronLeft size={16} /> 上一题
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => store.toggleBookmark(q.id)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-colors"
              style={{
                backgroundColor: isBookmarked ? 'var(--card-tint-lavender)' : 'transparent',
                color: isBookmarked ? 'var(--color-primary)' : 'var(--color-steel)',
                border: `1px solid ${isBookmarked ? 'var(--color-primary)' : 'var(--color-hairline)'}`,
              }}
            >
              <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
              {isBookmarked ? '已收藏' : '收藏'}
            </button>

            <button
              onClick={() => store.toggleMark(q.id)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-colors"
              style={{
                backgroundColor: isMarked ? 'var(--card-tint-rose)' : 'transparent',
                color: isMarked ? 'var(--color-error)' : 'var(--color-steel)',
                border: `1px solid ${isMarked ? 'var(--color-error)' : 'var(--color-hairline)'}`,
              }}
            >
              <Flag size={14} fill={isMarked ? 'currentColor' : 'none'} />
              {isMarked ? '已标记' : '标记'}
            </button>

            {isAnswered && !showExplanation && q.explanation && (
              <button
                onClick={() => setShowExplanation(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-colors"
                style={{ color: 'var(--color-link-blue)', border: '1px solid var(--color-hairline)' }}
              >
                <Eye size={14} /> 查看解析
              </button>
            )}
          </div>

          <button
            onClick={handleNext}
            disabled={store.currentIndex >= total - 1}
            className="btn-primary !py-2"
            style={{ opacity: store.currentIndex >= total - 1 ? 0.4 : 1 }}
          >
            下一题 <ChevronRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  return null;
}

// ==================== 子组件 ====================
function OperationCard({
  icon, title, subtitle, color, bgColor, disabled, onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  color: string;
  bgColor: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="card-base flex flex-col gap-2 cursor-pointer transition-all"
      style={{ padding: '14px 16px', opacity: disabled ? 0.4 : 1 }}
    >
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-md flex items-center justify-center" style={{ backgroundColor: bgColor, color }}>
          {icon}
        </div>
        <span className="text-body-sm-medium" style={{ color }}>{title}</span>
      </div>
      <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{subtitle}</span>
    </button>
  );
}

function StatDisplay({ value, label, color }: { value: number; label: string; color?: string }) {
  return (
    <div className="text-center">
      <p className="text-h3" style={{ color: color || 'var(--color-ink)' }}>{value}</p>
      <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>{label}</p>
    </div>
  );
}