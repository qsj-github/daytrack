import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BookOpen, TrendingUp,
  AlertTriangle, RotateCcw, BarChart3, Timer, CheckCircle2,
  Brain, List, Star, Flag, Lightbulb, HelpCircle
} from 'lucide-react';
import { AIChatPanel } from '@/components/ai/AIChatPanel';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { PracticeCard } from '@/components/PracticeCard';
import { getAvailableChapters, getTextbookQuestions, getExamQuestionsById, preloadExamCounts } from '@/data/questions';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS } from '@/data/questions/subjectsConfig';
import { getCachedExplanation, getOrGenerateExplanation } from '@/services/aiExplanationService';
import { getNextHint } from '@/services/aiHintService';
import { db } from '@/lib/db';
import type { AiExplanation, PracticeQuestion } from '@/types';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

type QuestionTypeGroup = { key: string; label: string };

const TYPE_GROUP_MAP: Record<string, QuestionTypeGroup> = {
  'choice': { key: 'single', label: '单选题' },
  'judgment': { key: 'single', label: '单选题' },
  'multi-choice': { key: 'multi', label: '多选题' },
  'fill-blank': { key: 'fill', label: '填空题' },
  'short-answer': { key: 'essay', label: '简答题' },
  'essay': { key: 'essay', label: '简答题' },
  'math-problem': { key: 'essay', label: '简答题' },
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

/** 章节短名：去掉"第X章"前缀和"- X 节"后缀，只保留核心标题 */
function shortChapterName(ch: string): string {
  // "第一章 操作系统概述 - 1 操作系统的基本概念" → "操作系统概述"
  let name = ch.replace(/^第[一二三四五六七八九十\d]+章\s*/, '');
  name = name.split(' - ')[0].trim();
  return name || ch;
}

function groupQuestionsByType(questions: PracticeQuestion[]) {
  const groups: { key: string; label: string; items: { question: PracticeQuestion; globalIndex: number }[] }[] = [];
  const groupMap = new Map<string, { key: string; label: string; items: { question: PracticeQuestion; globalIndex: number }[] }>();

  questions.forEach((q, idx) => {
    const g = TYPE_GROUP_MAP[q.type] || { key: 'other', label: '其他' };
    let group = groupMap.get(g.key);
    if (!group) {
      group = { key: g.key, label: g.label, items: [] };
      groupMap.set(g.key, group);
      groups.push(group);
    }
    group.items.push({ question: q, globalIndex: idx });
  });

  return groups;
}

export function PracticePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const store = usePracticeStore();
  const prevModeRef = useRef(store.mode);
  const progressStore = useStudyProgressStore();
  const weaknessStore = useWrongNoteStore();
  const checkinStore = useCheckinStore();

  const [checkinToast, setCheckinToast] = useState<string | null>(null);
  const autoCheckinDoneRef = useRef(false);

  const [subject, setSubject] = useState('');
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);
  const [isExplanationLoading, setIsExplanationLoading] = useState(false);
  const [wrongCount, setWrongCount] = useState(0);
  const [weakSpotCount, setWeakSpotCount] = useState(0);
  const [hints, setHints] = useState<string[]>([]);
  const [hintLevel, setHintLevel] = useState(0);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [examCounts, setExamCounts] = useState<Record<string, number>>({});
  const [loadingExamId, setLoadingExamId] = useState<string | null>(null);

  useEffect(() => {
    const all = TEXTBOOK_SUBJECTS.map(s => ({ id: s.id, name: s.name }));
    setSubjects(all);
    progressStore.fetchAll();

    const urlSubject = searchParams.get('subject');
    const urlChapter = searchParams.get('chapter');

    if (urlSubject && urlChapter && all.length > 0) {
      setSubject(urlSubject);
      store.startChapterPractice(urlSubject, urlChapter);
      setSearchParams({});
      return;
    }

    if (subject === '' && all.length > 0) setSubject(all[0].id);
  }, []);

  // 加载真题题目数量（只加载真题 JSON，不阻塞教材数据）
  useEffect(() => {
    preloadExamCounts().then(setExamCounts);
  }, []);

  useEffect(() => {
    if (!subject) return;
    const userId = 'main';
    db.practiceRecords
      .where('userId').equals(userId)
      .and((r) => r.isCorrect === false && r.subject === subject)
      .count()
      .then(setWrongCount);

    setWeakSpotCount(weaknessStore.getPlansBySubject(subject).filter((p: { phase: string }) => p.phase !== 'mastered').length);
  }, [subject, progressStore.progressList, weaknessStore.plans]);

  const chapters = getAvailableChapters(subject);
  const progress = progressStore.getProgress(subject);
  const currentRound = progress?.currentRound || 'round1';

  const chapterQuestionsCount = (ch: string) => getTextbookQuestions(subject, ch).length;

  const triggerExplanation = useCallback(async (question: PracticeQuestion) => {
    setIsExplanationLoading(true);
    setAiExplanation(null);

    try {
      const cached = await getCachedExplanation(question.id);
      if (cached) {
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

  const handleRequestExplanation = useCallback(() => {
    const q = store.currentQuestion;
    if (!q) return;
    triggerExplanation(q);
  }, [store.currentQuestion, triggerExplanation]);

  const handleRequestHint = useCallback(async () => {
    const q = store.currentQuestion;
    if (!q || hintLevel >= 3) return;

    setIsHintLoading(true);
    try {
      const { settings } = useSettingsStore.getState();
      if (!settings?.aiApiKey) return;

      const nextLevel = hintLevel + 1;
      const hint = await getNextHint(q, nextLevel, settings);
      if (hint) {
        setHints((prev) => [...prev, hint.hint]);
        setHintLevel(nextLevel);
      }
    } catch {
      // silent
    } finally {
      setIsHintLoading(false);
    }
  }, [store.currentQuestion, hintLevel]);

  const handleSubmitAnswer = async (questionId: string, answer: string) => {
    await store.submitAnswer(questionId, answer);
  };

  useEffect(() => {
    const q = store.currentQuestion;
    if (!q) return;

    setAiExplanation(null);
    setIsExplanationLoading(false);
    setHints([]);
    setHintLevel(0);
    setIsHintLoading(false);

    const result = store.results[q.id];
    if (result && !result.isCorrect) {
      getCachedExplanation(q.id).then((cached) => {
        if (cached) setAiExplanation(cached);
      });
    }
  }, [store.currentIndex, store.results]);

  // Auto-checkin when practice finishes
  useEffect(() => {
    if (store.isFinished && !autoCheckinDoneRef.current) {
      autoCheckinDoneRef.current = true;
      const results = store.results;
      const questionCount = Object.keys(results).length;
      const correctCount = Object.values(results).filter(r => r.isCorrect).length;
      if (questionCount > 0) {
        checkinStore.autoCheckin(questionCount, correctCount).then(({ isNew, streak }) => {
          if (isNew || streak > 0) {
            setCheckinToast(`🔥 已连续打卡 ${streak} 天！`);
            setTimeout(() => setCheckinToast(null), 3000);
          }
        });
      }
    }
  }, [store.isFinished]);

  // Reset auto-checkin flag when starting a new practice
  useEffect(() => {
    if (!store.isFinished) {
      autoCheckinDoneRef.current = false;
    }
  }, [store.isFinished]);

  const handleNext = () => store.nextQuestion();
  const handlePrev = () => store.prevQuestion();
  const handleRetry = () => store.reset();

  const isAnswered = store.currentQuestion ? !!store.results[store.currentQuestion.id] : false;

  // ==================== 首页：仪表盘布局 ====================
  if (!store.mode) {
    const completedChapters = progress?.chaptersCompleted || [];
    const totalChapters = chapters.length;
    const completedCount = chapters.filter((ch) => completedChapters.includes(ch)).length;

    const mockScores = progress?.mockExamScores || [];
    const bestScore = mockScores.length > 0
      ? Math.max(...mockScores.map((s) => s.accuracy * 100))
      : null;
    const latestScore = mockScores.length > 0
      ? mockScores[mockScores.length - 1]
      : null;

    return (
      <>
      <div className="max-w-6xl mx-auto p-8 space-y-8">
        {/* Banner 与概览区域 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* 左侧：欢迎与插图占位 */}
          <div className="md:col-span-2 card-base bg-gradient-to-br from-primary-50 to-primary-100/30 p-8 flex items-center justify-between relative overflow-hidden border border-primary-100">
            <div className="z-10 relative">
              <div className="flex items-center gap-2 mb-3">
                <span className="px-2.5 py-1 bg-white/80 text-primary-600 text-xs font-bold rounded shadow-sm">2025 考研 408</span>
                <span className="text-primary-600 text-xs font-medium">每天进步一点点</span>
              </div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">智能刷题中心</h1>
              <p className="text-gray-600 text-sm max-w-sm leading-relaxed">基于 AI 的知识漏洞诊断与个性化补弱，支持真题、教材习题与全真模拟考试。</p>
            </div>
            {/* 3D插画占位 */}
            <div className="w-40 h-32 bg-white/40 border-2 border-dashed border-primary-200 rounded-2xl flex flex-col items-center justify-center text-primary-400 text-sm shadow-sm rotate-3 hover:rotate-0 transition-transform">
              <Brain size={28} className="mb-2 opacity-60" />
              <span className="font-medium">3D 插画占位</span>
            </div>
          </div>
          
          {/* 右侧：当前科目数据概览 */}
          <div className="card-base p-6 flex flex-col justify-center gap-4">
            <h3 className="text-sm font-bold text-gray-700 flex items-center gap-2">
              <BarChart3 size={16} className="text-primary-500" /> 
              当前科目概览
            </h3>
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-gray-800">
              <span className="text-sm text-gray-500">待复习错题</span>
              <span className="text-lg font-bold text-red-500">{wrongCount}</span>
            </div>
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-gray-800">
              <span className="text-sm text-gray-500">攻坚弱项</span>
              <span className="text-lg font-bold text-orange-500">{weakSpotCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-500">最高模拟分</span>
              <span className="text-lg font-bold text-blue-500">{bestScore !== null ? `${Math.round(bestScore)}%` : '-'}</span>
            </div>
          </div>
        </div>

        {/* 科目练习 */}
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <BookOpen size={18} className="text-primary-500"/> 科目练习
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {subjects.map(s => {
               const p = progressStore.getProgress(s.id);
               const chs = getAvailableChapters(s.id);
               const t = chs.length;
               const c = chs.filter(ch => p?.chaptersCompleted?.includes(ch)).length;
               const pct = t > 0 ? Math.round((c / t) * 100) : 0;
               const isSelected = subject === s.id;

               return (
                 <div 
                   key={s.id} 
                   onClick={() => setSubject(s.id)}
                   className={`card-base p-5 cursor-pointer transition-all border-2 ${isSelected ? 'border-primary-500 shadow-md transform -translate-y-1 bg-white dark:bg-gray-900' : 'border-transparent hover:border-primary-200 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                 >
                   <div className="flex items-start justify-between mb-4">
                     <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${isSelected ? 'bg-primary-100 text-primary-600' : 'bg-gray-100 text-gray-400'}`}>
                       <BookOpen size={24} />
                     </div>
                     <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${p?.currentRound === 'round2' ? 'bg-primary-50 text-primary-600' : 'bg-gray-100 text-gray-500'}`}>
                       {p?.currentRound === 'round2' ? '二轮' : '一轮'}
                     </span>
                   </div>
                   <h3 className="font-bold text-gray-900 text-base mb-1">{s.name}</h3>
                   <p className="text-xs text-gray-500 mb-4">{c} / {t} 章节已完成</p>
                   
                   <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 mb-1.5">
                     <div className="bg-primary-500 h-1.5 rounded-full transition-all" style={{ width: `${pct}%` }}></div>
                   </div>
                   <div className="text-right text-[10px] text-gray-400 font-bold">{pct}%</div>
                 </div>
               )
            })}
          </div>

          {/* 历年真题 — 紧凑列表 */}
          {EXAM_SUBJECTS.length > 0 && (
            <div className="mt-6">
              <h2 className="text-lg font-bold text-gray-900 mb-3 flex items-center gap-2">
                <BarChart3 size={18} className="text-amber-500"/> 历年真题
              </h2>
              <div className="space-y-2">
                {EXAM_SUBJECTS.map(exam => {
                  const count = examCounts[exam.id] ?? 0;
                  return (
                    <div
                      key={exam.id}
                      className="flex items-center justify-between px-4 py-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-600 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="shrink-0 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
                          {exam.year}
                        </span>
                        <span className="font-medium text-gray-900 dark:text-gray-100 truncate">{exam.name}</span>
                        <span className="shrink-0 text-xs text-gray-400">{count}题</span>
                      </div>
                      <button
                        onClick={async () => {
                          setLoadingExamId(exam.id);
                          try {
                            await store.startExamPaperPractice(exam.id);
                          } finally {
                            setLoadingExamId(null);
                          }
                        }}
                        disabled={loadingExamId !== null}
                        className="shrink-0 ml-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-600 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:hover:bg-amber-900/50 transition-colors disabled:opacity-50"
                      >
                        {loadingExamId === exam.id ? '加载中…' : '开始练习'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 选中科目的章节列表 */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                 <List size={14} className="text-gray-400" />
                 章节目录
                 <span className="text-xs font-normal text-gray-400">{completedCount}/{totalChapters}</span>
              </h3>
              <div className="flex items-center gap-2">
                {completedCount === totalChapters && totalChapters > 0 && currentRound === 'round1' && (
                  <button
                    onClick={() => progressStore.startRound2(subject)}
                    className="px-2 py-1 rounded text-[11px] font-bold transition-colors bg-primary-50 text-primary-600 hover:bg-primary-100"
                  >
                    🎯 开启二轮
                  </button>
                )}
              </div>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {chapters.map((ch, idx) => {
                const completed = completedChapters.includes(ch);
                const questionCount = chapterQuestionsCount(ch);
                return (
                  <button
                    key={ch}
                    title={ch}
                    onClick={() => store.startChapterPractice(subject, ch)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-all text-left group ${completed ? 'border-green-200 bg-green-50/30' : 'border-gray-100 hover:border-primary-200 hover:bg-primary-50/30 dark:border-gray-800 dark:hover:bg-gray-800'}`}
                  >
                    <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 text-[10px] font-bold transition-colors ${completed ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-500 group-hover:bg-primary-100 group-hover:text-primary-600 dark:bg-gray-800'}`}>
                      {completed ? <CheckCircle2 size={12} /> : idx + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className={`text-xs truncate block ${completed ? 'text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-200 font-medium group-hover:text-primary-700 dark:group-hover:text-primary-400'}`}>{shortChapterName(ch)}</span>
                      <span className="text-[10px] text-gray-400">{questionCount}题</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 模拟考成绩趋势图 */}
        {mockScores.length > 0 && (
          <div className="card-base p-6">
            <div className="flex items-center gap-2 mb-4">
              <BarChart3 size={18} className="text-link-blue" />
              <span className="font-bold text-gray-900">模拟考成绩趋势</span>
              {latestScore && (
                <span className="ml-auto text-sm text-gray-500">
                  最近一次: {latestScore.score}/{latestScore.total} (<span className="font-bold">{Math.round(latestScore.accuracy * 100)}%</span>)
                </span>
              )}
            </div>
            <div className="flex items-end gap-3 h-24 mt-4">
              {mockScores.slice(-12).map((s, i) => {
                const pct = Math.round(s.accuracy * 100);
                const barColor = pct >= 80 ? 'bg-green-500' : pct >= 60 ? 'bg-primary-500' : 'bg-red-500';
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1.5 group">
                    <span className="text-xs text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity">{pct}%</span>
                    <div
                      className={`w-full rounded-t-md transition-all ${barColor} hover:opacity-80`}
                      style={{ height: `${Math.max(pct, 8)}%`, minHeight: 8 }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <CheckinToast message={checkinToast} />
    </>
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
      <>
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
      <CheckinToast message={checkinToast} />
      </>
    );
  }

  // ==================== 答题中 ====================
  if (store.currentQuestion) {
    const q = store.currentQuestion;
    const total = store.questions.length;
    const current = store.currentIndex + 1;
    const modeLabelMap: Record<string, string> = {
      chapter: '章节练习', exam: '模拟考试', 'wrong-questions': '错题重做', 'weak-spot': '二轮弱项',
    };
    const modeLabel = modeLabelMap[store.mode || ''] || '练习';
    const adaptiveDifficulty = weaknessStore.getAdaptiveDifficulty();
    const diffLabel = adaptiveDifficulty === 'easy' ? '简单' : adaptiveDifficulty === 'medium' ? '中等' : '困难';
    const dueReviews = weaknessStore.getDueReviews();
    const isExam = store.mode === 'exam';
    const timeLeft = store.examTimeLimit * 60 - store.examElapsed;
    const timeUrgent = isExam && timeLeft < 300;

    const typeLabel = TYPE_LABEL[q.type] || '选择题';
    const answeredCount = Object.keys(store.results).length;
    const unansweredCount = total - answeredCount;
    const markedCount = store.markedQuestions.size;

    const typeGroups = groupQuestionsByType(store.questions);
    const isBookmarked = store.bookmarks.has(q.id);
    const isMarked = store.markedQuestions.has(q.id);

    return (
      <>
      <div className="flex flex-col" style={{ height: 'calc(100vh - 56px)' }}>
        {/* 顶部栏 */}
        <div className="flex items-center justify-between px-4 py-2 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 rounded-md transition-colors hover:opacity-80" style={{ color: 'var(--color-steel)' }}>
              <ArrowLeft size={16} />
            </button>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>刷题中心</span>
            <span className="text-caption px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)' }}>{modeLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            {isExam && (
              <div
                className="flex items-center gap-1 px-2 py-1 rounded-md"
                style={{
                  backgroundColor: timeUrgent ? 'var(--card-tint-rose)' : 'var(--card-tint-yellow)',
                  color: timeUrgent ? 'var(--color-error)' : 'var(--color-charcoal)',
                }}
              >
                <Timer size={12} />
                <span className="text-caption-bold tabular-nums">{formatTime(timeLeft)}</span>
              </div>
            )}
            {!isExam && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-md"
                style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-charcoal)' }}
              >
                <TrendingUp size={12} />
                <span className="text-caption">{diffLabel}</span>
              </div>
            )}
            {dueReviews.length > 0 && (
              <button
                onClick={() => navigate('/wrong-note-summary')}
                className="flex items-center gap-1 px-2 py-1 rounded-md transition-colors"
                style={{ backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)' }}
              >
                <AlertTriangle size={12} />
                <span className="text-caption-bold">{dueReviews.length}</span>
              </button>
            )}
            {/* 设置按钮占位 */}
            <button className="p-1.5 rounded-md transition-colors hover:opacity-80" style={{ color: 'var(--color-steel)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
          </div>
        </div>

        {/* 三栏主体 */}
        <div className="flex-1 grid overflow-hidden" style={{ gridTemplateColumns: '220px 1fr 220px' }}>
          {/* 左侧栏 — 题号导航 */}
          <div className="border-r overflow-y-auto p-4" style={{ borderColor: 'var(--color-hairline)' }}>
            <h3 className="text-caption-bold mb-3" style={{ color: 'var(--color-ink)' }}>题号导航</h3>

            {typeGroups.map((group) => {
              const rangeStart = group.items[0].globalIndex + 1;
              const rangeEnd = group.items[group.items.length - 1].globalIndex + 1;
              return (
                <div key={group.key} className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-caption-bold" style={{ color: 'var(--color-ink)' }}>{group.label}</span>
                    <span className="text-micro" style={{ color: 'var(--color-steel)' }}>{rangeStart.toString().padStart(2, '0')}-{rangeEnd.toString().padStart(2, '0')}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {group.items.map(({ globalIndex }) => {
                      const num = globalIndex + 1;
                      const qId = store.questions[globalIndex].id;
                      const isCurrent = globalIndex === store.currentIndex;
                      const isAnsweredItem = !!store.results[qId];
                      const isMarkedItem = store.markedQuestions.has(qId);

                      let bg = 'var(--color-surface)';
                      let fg = 'var(--color-ink)';
                      let borderC = 'transparent';

                      if (isCurrent) {
                        bg = 'var(--color-primary)';
                        fg = 'var(--color-on-dark)';
                      } else if (isAnsweredItem) {
                        bg = 'var(--card-tint-mint)';
                        fg = 'var(--color-success)';
                      } else if (isMarkedItem) {
                        bg = 'var(--card-tint-yellow)';
                        fg = 'var(--color-charcoal)';
                      }

                      return (
                        <button
                          key={globalIndex}
                          onClick={() => store.goToQuestion(globalIndex)}
                          className="w-full h-9 rounded flex items-center justify-center text-caption-bold transition-all hover:opacity-80"
                          style={{ backgroundColor: bg, color: fg, border: isCurrent ? 'none' : `1px solid ${borderC}` }}
                        >
                          {num.toString().padStart(2, '0')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* 图例 */}
            <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
              <div className="grid grid-cols-2 gap-y-1.5 text-micro" style={{ color: 'var(--color-steel)' }}>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--color-surface)' }} /> 未答</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--card-tint-mint)' }} /> 已答</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--card-tint-yellow)' }} /> 标记</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--color-primary)' }} /> 当前</span>
              </div>
            </div>
          </div>

          {/* 中间栏 — 题目区 */}
          <div className="overflow-y-auto flex flex-col">
            <div className="flex-1 p-6">
              {/* 题目头信息 */}
              <div className="flex items-center gap-2 mb-4">
                <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
                  {typeLabel}
                </span>
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
                  第 {current.toString().padStart(2, '0')} 题 / 共 {total} 题
                </span>
                {q.difficulty && (
                  <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold"
                    style={q.difficulty === 'easy' ? { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' } : q.difficulty === 'medium' ? { backgroundColor: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' } : { backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}
                  >
                    {q.difficulty === 'easy' ? '简单' : q.difficulty === 'medium' ? '中等' : '困难'}
                  </span>
                )}
              </div>

              <PracticeCard
                question={q}
                onAnswer={handleSubmitAnswer}
                isAnswered={isAnswered}
                userAnswer={store.results[q.id]?.userAnswer}
                aiExplanation={aiExplanation}
                isExplanationLoading={isExplanationLoading}
                onRequestExplanation={handleRequestExplanation}
              />

              {/* 渐进式提示面板 */}
              {hints.length > 0 && (
                <div className="mt-4 rounded-xl border border-yellow-200 dark:border-yellow-800/40 bg-yellow-50/50 dark:bg-yellow-900/10 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-yellow-700 dark:text-yellow-400">
                    <HelpCircle size={14} />
                    渐进式提示 ({hintLevel}/3)
                  </div>
                  {hints.map((h, i) => (
                    <div key={i} className="flex gap-2 text-sm">
                      <span className="shrink-0 w-5 h-5 rounded-full bg-yellow-200 dark:bg-yellow-800 text-yellow-700 dark:text-yellow-300 text-[10px] font-bold flex items-center justify-center">
                        {i + 1}
                      </span>
                      <p className="text-gray-700 dark:text-gray-300 leading-relaxed">{h}</p>
                    </div>
                  ))}
                  {hintLevel >= 3 && (
                    <p className="text-xs text-gray-400 italic">已达最大提示次数，提交答案后可查看完整解析</p>
                  )}
                </div>
              )}
            </div>

            {/* 底部操作栏 */}
            <div className="border-t px-6 py-3 flex items-center justify-between" style={{ borderColor: 'var(--color-hairline)' }}>
              <button
                onClick={handlePrev}
                disabled={store.currentIndex === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80 disabled:opacity-30"
                style={{ color: 'var(--color-ink)' }}
              >
                <ArrowLeft size={14} /> 上一题
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => store.toggleBookmark(q.id)}
                  className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                  style={{
                    backgroundColor: isBookmarked ? 'var(--card-tint-yellow)' : 'transparent',
                    color: isBookmarked ? 'var(--color-charcoal)' : 'var(--color-steel)',
                  }}
                >
                  <Star size={14} fill={isBookmarked ? 'currentColor' : 'none'} /> 收藏
                </button>
                <button
                  onClick={() => store.toggleMark(q.id)}
                  className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                  style={{
                    backgroundColor: isMarked ? 'var(--card-tint-rose)' : 'transparent',
                    color: isMarked ? 'var(--color-error)' : 'var(--color-steel)',
                  }}
                >
                  <Flag size={14} fill={isMarked ? 'currentColor' : 'none'} /> 标记
                </button>
                {isAnswered && !isExam && (
                  <button
                    onClick={handleRequestExplanation}
                    disabled={isExplanationLoading}
                    className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                    style={{
                      backgroundColor: aiExplanation ? 'var(--card-tint-sky)' : 'transparent',
                      color: aiExplanation ? 'var(--color-link-blue)' : 'var(--color-steel)',
                    }}
                  >
                    <Lightbulb size={14} /> 解析
                  </button>
                )}
                {!isAnswered && !isExam && hintLevel < 3 && (
                  <button
                    onClick={handleRequestHint}
                    disabled={isHintLoading}
                    className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                    style={{
                      backgroundColor: hints.length > 0 ? 'var(--card-tint-yellow)' : 'transparent',
                      color: hints.length > 0 ? 'var(--color-charcoal)' : 'var(--color-steel)',
                    }}
                  >
                    <HelpCircle size={14} /> {isHintLoading ? '加载中…' : `提示${hintLevel > 0 ? ` (${hintLevel}/3)` : ''}`}
                  </button>
                )}
              </div>

              {isExam ? (
                <button
                  onClick={() => store.forceSubmit()}
                  className="px-4 py-2 rounded-md text-caption-bold text-white transition-all hover:opacity-90"
                  style={{ backgroundColor: 'var(--color-error)' }}
                >
                  提前交卷
                </button>
              ) : isAnswered ? (
                store.currentIndex < total - 1 ? (
                  <button onClick={handleNext} className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80" style={{ color: 'var(--color-primary)' }}>
                    下一题 <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    onClick={() => store.finishPractice()}
                    className="px-4 py-2 rounded-md text-caption-bold text-white transition-all hover:opacity-90"
                    style={{ backgroundColor: 'var(--color-success)' }}
                  >
                    查看结果
                  </button>
                )
              ) : (
                <button onClick={handleNext} disabled className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold opacity-30" style={{ color: 'var(--color-ink)' }}>
                  下一题 <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>

          {/* 右侧栏 — 统计面板 */}
          <div className="border-l overflow-y-auto p-4 flex flex-col" style={{ borderColor: 'var(--color-hairline)' }}>
            <h3 className="text-caption-bold mb-4" style={{ color: 'var(--color-ink)' }}>答题统计</h3>

            <div className="space-y-3 mb-6">
              <div className="flex items-center justify-between">
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>已答</span>
                <span className="text-body-sm-bold" style={{ color: 'var(--color-success)' }}>{answeredCount} 题</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>未答</span>
                <span className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>{unansweredCount} 题</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>标记</span>
                <span className="text-body-sm-bold" style={{ color: 'var(--color-charcoal)' }}>{markedCount} 题</span>
              </div>
            </div>

            {/* 结束练习按钮 */}
            <button
              onClick={() => store.finishPractice()}
              className="w-full py-2.5 rounded-md text-caption-bold text-white transition-all hover:opacity-90 mb-6"
              style={{ backgroundColor: 'var(--color-primary)' }}
            >
              结束练习
            </button>

            {/* 进度条 */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>完成进度</span>
                <span className="text-caption-bold" style={{ color: 'var(--color-ink)' }}>{Math.round((answeredCount / total) * 100)}%</span>
              </div>
              <div className="w-full rounded-full h-1.5" style={{ backgroundColor: 'var(--color-hairline)' }}>
                <div className="h-1.5 rounded-full transition-all" style={{ width: `${(answeredCount / total) * 100}%`, backgroundColor: 'var(--color-primary)' }} />
              </div>
            </div>

            {/* 知识点 */}
            {q.chapter && (
              <div className="mt-2">
                <h4 className="text-caption-bold mb-2" style={{ color: 'var(--color-ink)' }}>本题知识点</h4>
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-micro" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
                    {q.chapter}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* AI 辅导聊天面板 */}
        <AIChatPanel
          questionContext={q ? { id: q.id, question: q.question, subject: store.subject ?? undefined, chapter: q.chapter } : null}
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          onToggle={() => setChatOpen((v) => !v)}
        />
      </div>
      <CheckinToast message={checkinToast} />
      </>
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

function CheckinToast({ message }: { message: string | null }) {
  if (!message) return null;
  return createPortal(
    <div
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl text-sm font-bold text-white shadow-lg animate-fade-in-up"
      style={{ backgroundColor: 'var(--color-success, #22c55e)' }}
    >
      {message}
    </div>,
    document.body,
  );
}
