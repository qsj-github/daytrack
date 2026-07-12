/**
 * MockExamPage — 模拟考试页面
 * 配置考试参数 → 生成试卷 → 答题 → 结果分析
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Timer, Play, ChevronLeft, ChevronRight, CheckCircle, XCircle,
  RotateCcw, Target, Zap, Award, Sparkles,
  ChevronDown, ChevronUp,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { PracticeCard } from '@/components/PracticeCard';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import { generateExamPaper, analyzeExamResult, type ExamConfig, type ExamResult } from '@/services/mockExamService';
import { getExplanation, getCachedExplanationLegacy } from '@/services/aiExplanationService';
import { db } from '@/lib/db';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { computeAdaptiveReviewForQuestion } from '@/services/adaptiveReviewService';
import { useScoringStore } from '@/store/useScoringStore';
import { ScoreDisplay } from '@/components/ScoreDisplay';
import { api } from '@/services/api';
import type { PracticeQuestion, AiExplanation, PracticeRecord } from '@/types';

type Phase = 'config' | 'exam' | 'result';

const DEFAULT_CONFIG: ExamConfig = {
  subject: 'data-structure',
  totalQuestions: 20,
  difficulty: 'mixed',
  weaknessRatio: 0.3,
  newQuestionRatio: 0.5,
  timeLimit: 60,
  questionSource: 'static',
  aiQuestionRatio: 0.3,
};

export const MockExamPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const { settings } = useSettingsStore();
  const { scoreEssay, scoring, scoreResults } = useScoringStore();

  const [phase, setPhase] = useState<Phase>('config');
  const [config, setConfig] = useState<ExamConfig>(DEFAULT_CONFIG);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [examResult, setExamResult] = useState<ExamResult | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [startTime, setStartTime] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const handleSubmitRef = useRef<() => void>(() => {});
  const recordsRef = useRef<PracticeRecord[]>([]);

  // AI 解析状态
  const [expandedQuestions, setExpandedQuestions] = useState<Set<string>>(new Set());
  const [explanations, setExplanations] = useState<Map<string, AiExplanation>>(new Map());
  const [loadingExplanations, setLoadingExplanations] = useState<Set<string>>(new Set());
  const [explanationErrors, setExplanationErrors] = useState<Set<string>>(new Set());

  // 保持 ref 指向最新的提交函数，避免 setInterval 闭包捕获旧 state
  const handleSubmitExam = useCallback(async () => {
    clearInterval(timerRef.current);
    setIsAnalyzing(true);
    try {
      const result = analyzeExamResult(questions, userAnswers, startTime, Date.now());
      setExamResult(result);
      setPhase('result');

      // 持久化考试结果到 practiceRecords — 关闭数据闭环
      const userId = currentUser?.id || 'main';
      const records: PracticeRecord[] = [];
      for (const q of questions) {
        const userAnswer = userAnswers[q.id] || '(未作答)';
        const isSubjective = ['essay', 'short-answer', 'translation', 'writing'].includes(q.type);
        const isCorrect = userAnswer === '(未作答)' ? false : (isSubjective ? false : checkAnswer(userAnswer, q));

        let adaptiveResult = null;
        if (!isSubjective) {
          adaptiveResult = await computeAdaptiveReviewForQuestion({
            userId,
            questionId: q.id,
            isCorrect,
            userAnswer,
            correctAnswer: q.answer,
            nodeId: q.nodeId,
            subject: q.subject,
          });
        }

        records.push({
          id: crypto.randomUUID(),
          questionId: q.id,
          userId,
          userAnswer,
          correctAnswer: q.answer,
          isCorrect,
          subject: q.subject,
          chapter: q.chapter,
          nodeId: q.nodeId,
          source: q.source,
          sourceLabel: q.sourceLabel,
          answeredAt: Date.now(),
          reviewedCount: 0,
          lastReviewedAt: Date.now(),
          sm2EfFactor: adaptiveResult?.sm2.efFactor,
          sm2Interval: adaptiveResult?.sm2.interval,
          sm2Repetitions: adaptiveResult?.sm2.repetitions ?? 0,
          sm2LastQuality: adaptiveResult?.sm2.lastQuality,
          nextReviewAt: adaptiveResult?.sm2.nextReviewAt,
          qFactorBreakdown: adaptiveResult?.recordFields.qFactorBreakdown,
          intervalBase: adaptiveResult?.recordFields.intervalBase,
          intervalFinal: adaptiveResult?.recordFields.intervalFinal,
          urgencyMultiplier: adaptiveResult?.recordFields.urgencyMultiplier,
          errorCompression: adaptiveResult?.recordFields.errorCompression,
        });
      }
      await db.practiceRecords.bulkAdd(records);
      recordsRef.current = records;

      // 同步到服务器（fire-and-forget）
      api.post('/api/sync/practice', { records }).catch(() => {});

      // 记录模拟考试成绩到学习进度
      useStudyProgressStore.getState().recordMockExamScore(
        config.subject, result.correct, result.totalQuestions,
      );

      // 结束练习会话
      useWrongNoteStore.getState().endSession();

      // 触发错误基因分析 + SM-2 复习调度
      const wrongStore = useWrongNoteStore.getState();
      const questionById = new Map(questions.map(q => [q.id, q]));
      for (const record of records) {
        const q = questionById.get(record.questionId);
        const isSubj = q ? ['essay', 'short-answer', 'translation', 'writing'].includes(q.type) : false;
        if (!isSubj && record.isCorrect) {
          const priorWrong = await db.practiceRecords
            .where('questionId').equals(record.questionId)
            .and(r => r.userId === userId && !r.isCorrect && r.id !== record.id)
            .toArray();
          const priorIds = new Set(priorWrong.map(r => r.id));
          for (const plan of wrongStore.plans) {
            if (plan.recordIds.some(rid => priorIds.has(rid))) {
              wrongStore.processCorrectAnswer(plan.subject, plan.knowledgePoint, plan.errorCategory);
            }
          }
        } else if (!isSubj && q && isChoiceLike(q)) {
          await wrongStore.processWrongAnswer(record);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '分析失败');
    } finally {
      setIsAnalyzing(false);
    }
  }, [questions, userAnswers, startTime, currentUser, config.subject]);

  useEffect(() => {
    handleSubmitRef.current = handleSubmitExam;
  }, [handleSubmitExam]);

  // 倒计时（timeLeft 通过 setInterval 回调内函数式更新，不需要加到依赖数组）
  useEffect(() => {
    if (phase !== 'exam' || timeLeft <= 0) return;
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          handleSubmitRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handleStartExam = useCallback(async () => {
    if (!currentUser) return;
    setIsLoading(true);
    setError('');
    try {
      const qs = await generateExamPaper(currentUser.id, config);
      if (qs.length === 0) {
        setError('题库中没有符合条件的题目');
        return;
      }
      setQuestions(qs);
      setCurrentIndex(0);
      setUserAnswers({});
      setStartTime(Date.now());
      setPhase('exam');
      setTimeLeft(config.timeLimit ? config.timeLimit * 60 : 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '生成试卷失败');
    } finally {
      setIsLoading(false);
    }
  }, [config, currentUser]);

  // 进入结果阶段时批量检查缓存
  useEffect(() => {
    if (phase !== 'result' || questions.length === 0) return;
    let cancelled = false;
    (async () => {
      const cached = new Map<string, AiExplanation>();
      await Promise.all(
        questions.map(async (q) => {
          const exp = await getCachedExplanationLegacy(q.id);
          if (exp && !cancelled) cached.set(q.id, exp);
        })
      );
      if (!cancelled) setExplanations(cached);
    })();
    return () => { cancelled = true; };
  }, [phase, questions]);

  const handleAnswer = useCallback((questionId: string, answer: string, _signals?: import('@/types').AnswerBehaviorSignals) => {
    setUserAnswers((prev) => ({ ...prev, [questionId]: answer }));
  }, []);

  const toggleExpand = useCallback((questionId: string) => {
    setExpandedQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }, []);

  const handleGenerateExplanation = useCallback(async (question: PracticeQuestion) => {
    const qid = question.id;
    setLoadingExplanations((prev) => new Set(prev).add(qid));
    setExplanationErrors((prev) => { const next = new Set(prev); next.delete(qid); return next; });
    try {
      const result = await getExplanation({
        questionId: question.id,
        text: question.question,
        options: question.options,
        answer: question.answer,
        subject: question.subject,
        chapter: question.chapter,
      });
      if (!result.failed) {
        setExplanations((prev) => new Map(prev).set(qid, {
          id: `exp-${question.id}`,
          questionId: question.id,
          explanation: result.explanation,
          knowledgePoint: '',
          sources: result.sources,
          createdAt: Date.now(),
          expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
        }));
      }
    } catch {
      setExplanationErrors((prev) => new Set(prev).add(qid));
    } finally {
      setLoadingExplanations((prev) => { const next = new Set(prev); next.delete(qid); return next; });
    }
  }, []);

  const handleRetry = useCallback(() => {
    setPhase('config');
    setQuestions([]);
    setUserAnswers({});
    setExamResult(null);
    setCurrentIndex(0);
    setExpandedQuestions(new Set());
    setExplanations(new Map());
    setLoadingExplanations(new Set());
    setExplanationErrors(new Set());
    recordsRef.current = [];
  }, []);

  const answeredCount = Object.keys(userAnswers).length;
  const currentQ = questions[currentIndex];
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  if (!currentUser) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Target size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="text-gray-500 mb-4">请先登录使用模拟考试</p>
          <button onClick={() => navigate('/login')} className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm font-bold">
            去登录
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* 页面头部 */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-orange-500 to-red-500 text-white">
          <Target size={20} />
        </div>
        <div>
          <h1 className="text-xl font-black" style={{ color: 'var(--color-ink, #111)' }}>模拟考试</h1>
          <p className="text-xs text-gray-400">按薄弱点智能组卷，模拟真实考试体验</p>
        </div>
      </div>

      {/* ========== 配置阶段 ========== */}
      {phase === 'config' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
          {/* 科目选择 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">考试科目</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TEXTBOOK_SUBJECTS.map((s: { id: string; name: string }) => (
                <button
                  key={s.id}
                  onClick={() => setConfig((c) => ({ ...c, subject: s.id }))}
                  className={cn(
                    'p-3 rounded-xl text-xs font-medium border-2 transition-all text-center',
                    config.subject === s.id
                      ? 'border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200'
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          {/* 题量 + 时间 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">题量</label>
              <select
                value={config.totalQuestions}
                onChange={(e) => setConfig((c) => ({ ...c, totalQuestions: Number(e.target.value) }))}
                className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                style={{ backgroundColor: 'var(--color-canvas, #fafafa)', border: '1px solid var(--color-hairline, #e5e7eb)', color: 'var(--color-ink, #111)' }}
              >
                {[10, 15, 20, 30, 40, 50].map((n) => (
                  <option key={n} value={n}>{n} 题</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">时间限制</label>
              <select
                value={config.timeLimit}
                onChange={(e) => setConfig((c) => ({ ...c, timeLimit: Number(e.target.value) }))}
                className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                style={{ backgroundColor: 'var(--color-canvas, #fafafa)', border: '1px solid var(--color-hairline, #e5e7eb)', color: 'var(--color-ink, #111)' }}
              >
                <option value={0}>不限时</option>
                <option value={30}>30 分钟</option>
                <option value={60}>60 分钟</option>
                <option value={90}>90 分钟</option>
                <option value={120}>120 分钟</option>
              </select>
            </div>
          </div>

          {/* 难度 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">难度</label>
            <div className="flex gap-2">
              {(['easy', 'medium', 'hard', 'mixed'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setConfig((c) => ({ ...c, difficulty: d }))}
                  className={cn(
                    'flex-1 py-2.5 rounded-lg text-xs font-medium border transition-all',
                    config.difficulty === d
                      ? 'border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-900/20'
                      : 'border-gray-200 dark:border-gray-700 text-gray-500 hover:border-gray-300'
                  )}
                >
                  {d === 'easy' ? '简单' : d === 'medium' ? '中等' : d === 'hard' ? '困难' : '混合'}
                </button>
              ))}
            </div>
          </div>

          {/* 薄弱比例滑块 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">
              薄弱点选题比例：<span className="text-primary-500">{Math.round(config.weaknessRatio! * 100)}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={(config.weaknessRatio ?? 0) * 100}
              onChange={(e) => setConfig((c) => ({ ...c, weaknessRatio: Number(e.target.value) / 100 }))}
              className="w-full accent-primary-500"
            />
            <div className="flex justify-between text-[10px] text-gray-400 mt-1">
              <span>随机选题</span>
              <span>聚焦薄弱</span>
            </div>
          </div>

          {/* 题源选择 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">题源</label>
            <div className="flex gap-2">
              {([
                { value: 'static' as const, label: '静态题库' },
                { value: 'ai' as const, label: 'AI 生成' },
                { value: 'mixed' as const, label: '混合模式' },
              ]).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setConfig((c) => ({ ...c, questionSource: opt.value }))}
                  className={cn(
                    'flex-1 py-2.5 rounded-lg text-xs font-medium border transition-all flex items-center justify-center gap-1.5',
                    config.questionSource === opt.value
                      ? 'border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-900/20'
                      : 'border-gray-200 dark:border-gray-700 text-gray-500 hover:border-gray-300'
                  )}
                >
                  {opt.value !== 'static' && <Sparkles size={12} />}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* AI 题比例滑块 — 仅混合模式 */}
          {config.questionSource === 'mixed' && (
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">
                AI 生成题占比：<span className="text-primary-500">{Math.round((config.aiQuestionRatio ?? 0.3) * 100)}%</span>
              </label>
              <input
                type="range"
                min={10}
                max={90}
                value={(config.aiQuestionRatio ?? 0.3) * 100}
                onChange={(e) => setConfig((c) => ({ ...c, aiQuestionRatio: Number(e.target.value) / 100 }))}
                className="w-full accent-primary-500"
              />
              <div className="flex justify-between text-[10px] text-gray-400 mt-1">
                <span>10%</span>
                <span>90%</span>
              </div>
            </div>
          )}

          {/* AI 模式提示 */}
          {config.questionSource === 'ai' && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 text-xs">
              <Sparkles size={14} className="mt-0.5 shrink-0" />
              <span>AI 生成题需要先在「AI 出题」页面生成并保存题目</span>
            </div>
          )}

          {error && <p className="text-xs text-red-500 text-center">{error}</p>}

          <button
            onClick={handleStartExam}
            disabled={isLoading}
            className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl text-sm font-bold hover:from-orange-600 hover:to-red-600 disabled:opacity-40 transition-all flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <Play size={16} />
            )}
            开始考试
          </button>
        </div>
      )}

      {/* ========== 考试阶段 ========== */}
      {phase === 'exam' && currentQ && (
        <div className="space-y-4">
          {/* 考试信息栏 */}
          <div className="flex items-center justify-between p-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-4">
              <span className="text-xs text-gray-400">
                {currentIndex + 1} / {questions.length}
              </span>
              <span className="text-xs text-gray-400">
                已答 {answeredCount} 题
              </span>
            </div>
            {timeLeft > 0 && (
              <div className={cn(
                'flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-bold',
                timeLeft < 300 ? 'bg-red-50 text-red-600 dark:bg-red-900/20' : 'bg-gray-50 text-gray-600 dark:bg-gray-800'
              )}>
                <Timer size={12} />
                {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
              </div>
            )}
          </div>

          {/* 题目卡 */}
          <PracticeCard
            question={currentQ}
            userAnswer={userAnswers[currentQ.id] || ''}
            isAnswered={!!userAnswers[currentQ.id]}
            onAnswer={handleAnswer}
            isExamMode
          />

          {/* 导航按钮 */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              disabled={currentIndex === 0}
              className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors"
            >
              <ChevronLeft size={14} /> 上一题
            </button>

            {/* 题目快速导航 */}
            <div className="flex flex-wrap gap-1 max-w-[300px]">
              {questions.map((q, i) => (
                <button
                  key={q.id}
                  onClick={() => setCurrentIndex(i)}
                  className={cn(
                    'w-6 h-6 rounded text-[10px] font-medium transition-all',
                    i === currentIndex
                      ? 'bg-primary-500 text-white'
                      : userAnswers[q.id]
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400'
                      : 'bg-gray-100 text-gray-400 dark:bg-gray-800'
                  )}
                >
                  {i + 1}
                </button>
              ))}
            </div>

            {currentIndex < questions.length - 1 ? (
              <button
                onClick={() => setCurrentIndex((i) => i + 1)}
                className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                下一题 <ChevronRight size={14} />
              </button>
            ) : (
              <button
                onClick={handleSubmitExam}
                disabled={isAnalyzing}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-40 transition-colors"
              >
                {isAnalyzing ? '分析中...' : '交卷'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ========== 结果阶段 ========== */}
      {phase === 'result' && examResult && (
        <div className="space-y-5">
          {/* 成绩卡 */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 text-center">
            <Award size={48} className="mx-auto mb-3 text-yellow-500" />
            <div className="text-5xl font-black mb-1" style={{ color: 'var(--color-ink, #111)' }}>
              {examResult.score}<span className="text-lg text-gray-400">分</span>
            </div>
            <p className="text-sm text-gray-500">
              答对 {examResult.correct}/{examResult.totalQuestions} 题 · 正确率 {Math.round(examResult.accuracy * 100)}%
            </p>
            {examResult.duration > 0 && (
              <p className="text-xs text-gray-400 mt-1">
                用时 {Math.floor(examResult.duration / 60000)}分{Math.floor((examResult.duration % 60000) / 1000)}秒
              </p>
            )}
          </div>

          {/* 章节分析 */}
          {examResult.chapterBreakdown.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
              <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>章节分析</h3>
              <div className="space-y-2">
                {examResult.chapterBreakdown.map((ch) => (
                  <div key={ch.chapter} className="flex items-center gap-3">
                    <span className="text-xs text-gray-500 w-32 truncate">{ch.chapter}</span>
                    <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                      <div
                        className={cn('h-full rounded-full', ch.accuracy >= 0.7 ? 'bg-green-500' : ch.accuracy >= 0.4 ? 'bg-yellow-500' : 'bg-red-500')}
                        style={{ width: `${ch.accuracy * 100}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-400 w-12 text-right">{ch.correct}/{ch.total}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 逐题解析 */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
            <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>逐题解析</h3>
            <div className="space-y-2">
              {questions.map((q, idx) => {
                const userAns = userAnswers[q.id] || '';
                const isSubj = ['essay', 'short-answer', 'translation', 'writing'].includes(q.type);
                const scored = isSubj ? scoreResults[q.id] : null;
                const isCorrect = isSubj
                  ? (scored ? scored.score / scored.maxScore >= 0.6 : false)
                  : !!(userAns && checkAnswer(userAns, q));
                const isExpanded = expandedQuestions.has(q.id);
                const exp = explanations.get(q.id);
                const isLoadingExp = loadingExplanations.has(q.id);
                const hasError = explanationErrors.has(q.id);
                const summary = q.question.length > 50 ? q.question.slice(0, 50) + '...' : q.question;

                return (
                  <div key={q.id} className="border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden">
                    {/* 折叠头部 */}
                    <button
                      onClick={() => toggleExpand(q.id)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                    >
                      {isCorrect ? (
                        <CheckCircle size={16} className="text-green-500 shrink-0" />
                      ) : userAns ? (
                        <XCircle size={16} className="text-red-500 shrink-0" />
                      ) : (
                        <XCircle size={16} className="text-gray-300 shrink-0" />
                      )}
                      <span className="text-xs font-bold text-gray-400 w-6 shrink-0">{idx + 1}</span>
                      <span className="text-xs text-gray-600 dark:text-gray-400 flex-1 truncate">{summary}</span>
                      {isExpanded ? <ChevronUp size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
                    </button>

                    {/* 展开内容 */}
                    {isExpanded && (
                      <div className="px-4 pb-4 space-y-3 border-t border-gray-100 dark:border-gray-800">
                        {/* 完整题目 */}
                        <div className="pt-3">
                          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-ink, #111)' }}>{q.question}</p>
                          {q.options && q.options.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {q.options.map((opt, oi) => (
                                <p key={oi} className="text-xs text-gray-500 pl-2">{opt}</p>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* 答案对比 */}
                        <div className="flex items-center gap-4 text-xs">
                          <span className="text-gray-400">
                            你的答案：
                            <span className={cn('font-bold ml-1', isCorrect ? 'text-green-600' : userAns ? 'text-red-600' : 'text-gray-400')}>
                              {userAns || '未作答'}
                            </span>
                          </span>
                          <span className="text-gray-400">
                            正确答案：
                            <span className="font-bold text-green-600 ml-1">{q.answer}</span>
                          </span>
                        </div>

                        {['essay', 'short-answer', 'translation', 'writing'].includes(q.type) && userAns && (
                          <div className="border-t pt-3" style={{ borderColor: 'var(--color-hairline-soft)' }}>
                            {scoreResults[q.id] ? (
                              <ScoreDisplay
                                score={scoreResults[q.id]!.score}
                                maxScore={scoreResults[q.id]!.maxScore}
                                subScores={scoreResults[q.id]!.subScores}
                              />
                            ) : (
                              <button
                                onClick={() => {
                                  const rec = recordsRef.current?.find(r => r.questionId === q.id);
                                  if (rec) scoreEssay(q, userAns, rec.id);
                                }}
                                disabled={scoring[q.id]}
                                className="w-full py-2 text-xs font-bold bg-gradient-to-r from-purple-500 to-indigo-500 text-white rounded-lg hover:from-purple-600 hover:to-indigo-600 disabled:opacity-40 transition-all"
                              >
                                {scoring[q.id] ? '评分中...' : 'AI 评分'}
                              </button>
                            )}
                          </div>
                        )}

                        {/* AI 解析区域 */}
                        {exp ? (
                          <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20">
                            <div className="flex items-center gap-1.5 mb-1.5">
                              <Sparkles size={12} className="text-blue-500" />
                              <span className="text-xs font-bold text-blue-600 dark:text-blue-400">AI 解析</span>
                            </div>
                            <p className="text-xs leading-relaxed text-blue-800 dark:text-blue-300">{exp.explanation}</p>
                          </div>
                        ) : isLoadingExp ? (
                          <div className="space-y-2 p-3 rounded-lg bg-gray-50 dark:bg-gray-800">
                            <div className="h-3 w-24 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                            <div className="h-3 w-full rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                            <div className="h-3 w-3/4 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                          </div>
                        ) : (
                          <div>
                            {hasError && (
                              <p className="text-xs text-red-500 mb-2">解析生成失败，请重试</p>
                            )}
                            <button
                              onClick={() => handleGenerateExplanation(q)}
                              disabled={!settings}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-600 bg-purple-50 dark:bg-purple-900/20 dark:text-purple-400 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 disabled:opacity-40 transition-colors"
                            >
                              <Sparkles size={12} />
                              生成 AI 解析
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 薄弱点 + 强项 */}
          <div className="grid grid-cols-2 gap-4">
            {examResult.weakPoints.length > 0 && (
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
                <h3 className="text-sm font-bold mb-3 text-red-500">薄弱点</h3>
                <ul className="space-y-1">
                  {examResult.weakPoints.map((wp) => (
                    <li key={wp} className="text-xs text-gray-500 flex items-center gap-1.5">
                      <Zap size={10} className="text-red-400" /> {wp}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {examResult.strongPoints.length > 0 && (
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
                <h3 className="text-sm font-bold mb-3 text-green-500">强项</h3>
                <ul className="space-y-1">
                  {examResult.strongPoints.map((sp) => (
                    <li key={sp} className="text-xs text-gray-500 flex items-center gap-1.5">
                      <CheckCircle size={10} className="text-green-400" /> {sp}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 建议复习 */}
          {examResult.suggestedReview.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6">
              <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--color-ink, #111)' }}>建议复习</h3>
              <div className="flex flex-wrap gap-2">
                {examResult.suggestedReview.map((sr) => (
                  <span key={sr} className="px-3 py-1.5 text-xs rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400">
                    {sr}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          <div className="flex gap-3">
            <button
              onClick={handleRetry}
              className="flex-1 py-2.5 text-sm font-medium border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5"
              style={{ color: 'var(--color-ink, #111)' }}
            >
              <RotateCcw size={14} /> 再考一次
            </button>
            <button
              onClick={() => navigate('/wrong-note-summary')}
              className="flex-1 py-2.5 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 transition-colors"
            >
              查看错题本
            </button>
          </div>
        </div>
      )}

      {/* 分析中遮罩 */}
      {isAnalyzing && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-8 text-center shadow-2xl">
            <div className="animate-spin w-8 h-8 border-3 border-primary-500 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-sm text-gray-500">正在分析考试结果...</p>
          </div>
        </div>
      )}
    </div>
  );
};
