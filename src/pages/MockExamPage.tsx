/**
 * MockExamPage — 模拟考试页面
 * 三种模式：
 * - 智能组卷：按薄弱点/难度自由组卷（原有流程，仅客观题）
 * - 真题整卷：408 真题整卷仿真（2009-2025，47 题 / 150 分制 / 大题自评对答案）
 * - 历史成绩：整卷模考记录与趋势，支持未完成自评续评
 */
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Timer, Play, ChevronLeft, ChevronRight, CheckCircle, XCircle,
  RotateCcw, Target, Zap, Award, Sparkles, ArrowLeft,
  ChevronDown, ChevronUp, Flag, History, FileText, Brain, ClipboardList,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { safeId } from '@/utils/uuid';
import toast from 'react-hot-toast';
import { QuotaError } from '@/services/rag/streamService';
import { useAuthStore } from '@/store/useAuthStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { PracticeCard } from '@/components/PracticeCard';
import { AnswerSheetGrid } from '@/components/mock-exam/AnswerSheetGrid';
import { EssayExamCard } from '@/components/mock-exam/EssayExamCard';
import { SelfGradingPanel } from '@/components/mock-exam/SelfGradingPanel';
import { AITutorDrawer, type TutorContext } from '@/components/ai/AITutorDrawer';
import { RealExamResultView } from '@/components/mock-exam/RealExamResultView';
import { ExamHistoryPanel } from '@/components/mock-exam/ExamHistoryPanel';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import { loadExamQuestionsById } from '@/data/questions';
import {
  getRealExamYears, getPaperMeta, getQuestionNo,
  EXAM_TIME_LIMIT_MINUTES, type ExamPaperMeta,
} from '@/data/questions/examPaperMeta';
import {
  generateExamPaper, analyzeExamResult, generateRealExamPaper, buildRealExamResult,
  applySelfScore, recalcScores, getRealExamMaxScore, findUngradedEssays,
  type ExamConfig, type ExamResult,
} from '@/services/mockExamService';
import { getExamHistory, saveExamResult, deleteExamResult, syncMockExamResultsWithCloud } from '@/services/mockExamResultService';
import { db } from '@/lib/db';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { computeAdaptiveReviewForQuestion } from '@/services/adaptiveReviewService';
import { useScoringStore } from '@/store/useScoringStore';
import { ScoreDisplay } from '@/components/ScoreDisplay';
import { flushPendingSync } from '@/services/sync/practiceSync';
import type { PracticeQuestion, AiExplanation, PracticeRecord, MockExamResult, AnswerBehaviorSignals } from '@/types';
import { ROUTES } from '@/constants/routes';

type Phase = 'config' | 'exam' | 'grading' | 'result';
type TopTab = 'smart' | 'real' | 'history';
type ExamMode = 'smart' | 'real';

const REAL_EXAM_YEARS = getRealExamYears();

const DEFAULT_CONFIG: ExamConfig = {
  subject: 'data-structure',
  totalQuestions: 20,
  difficulty: 'mixed',
  weaknessRatio: 0.3,
  newQuestionRatio: 0.5,
  timeLimit: 60,
};

const SUBJECTIVE_TYPES = ['essay', 'short-answer', 'translation', 'writing'];
const isSubjective = (q: PracticeQuestion) => SUBJECTIVE_TYPES.includes(q.type);

/**
 * 构建单条练习记录（SM-2/自适应字段由 computeAdaptiveReviewForQuestion 统一计算）
 * 主观题默认跳过 SM-2（保持"未评分冷启动"语义，评分/自评后再折算），withSm2 显式开启
 */
async function makePracticeRecord(
  userId: string,
  q: PracticeQuestion,
  userAnswer: string,
  isCorrect: boolean,
  extra?: { score?: number; maxScore?: number; withSm2?: boolean },
): Promise<PracticeRecord> {
  const withSm2 = extra?.withSm2 ?? !isSubjective(q);
  const adaptiveResult = withSm2 ? await computeAdaptiveReviewForQuestion({
    userId,
    questionId: q.id,
    isCorrect,
    userAnswer,
    correctAnswer: q.answer,
    nodeId: q.nodeId,
    subject: q.subject,
  }) : null;
  const scoreRate = extra?.maxScore && extra.maxScore > 0 && extra.score !== undefined
    ? extra.score / extra.maxScore
    : undefined;
  return {
    id: safeId(),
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
    syncStatus: 'pending',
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
    ...(extra?.score !== undefined && extra.maxScore ? { score: extra.score, maxScore: extra.maxScore } : {}),
    ...(scoreRate !== undefined ? { scoreRate } : {}),
  };
}

/**
 * 客观题记录的后置处理：判对推进补弱计划、判错入错题本（AI 诊断逐题隔离失败）
 * 返回诊断失败题数
 */
async function runObjectiveSideEffects(
  userId: string,
  records: PracticeRecord[],
  questions: PracticeQuestion[],
): Promise<number> {
  const wrongStore = useWrongNoteStore.getState();
  const questionById = new Map(questions.map(q => [q.id, q]));
  let diagnosisFailed = 0;
  for (const record of records) {
    const q = questionById.get(record.questionId);
    if (!q || !isChoiceLike(q)) continue;
    if (record.isCorrect) {
      const priorWrong = await db.practiceRecords
        .where('questionId').equals(record.questionId)
        .and(r => r.userId === userId && !r.isCorrect && r.id !== record.id)
        .toArray();
      const priorIds = priorWrong.map(r => r.id);
      // 查库反查关联计划并推进（内存 plans 仅突破页加载，直接读会静默丢失进度）
      if (priorIds.length > 0) {
        await wrongStore.processCorrectAnswerForRecords(priorIds);
      }
    } else {
      // false=诊断失败(已入重试队列),throw=本地异常,同样按失败计数
      const ok = await wrongStore.processWrongAnswer(record).catch(() => false);
      if (!ok) diagnosisFailed++;
    }
  }
  return diagnosisFailed;
}

export const MockExamPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const { settings } = useSettingsStore();
  const { scoreEssay, scoring, scoreResults } = useScoringStore();

  const [activeTab, setActiveTab] = useState<TopTab>('smart');
  /** 本次会话的考试模式（进入 exam/grading/result 后生效，切 tab 不影响进行中的考试） */
  const [examMode, setExamMode] = useState<ExamMode>('smart');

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
  const handleSubmitRef = useRef<() => void>(() => undefined);
  const recordsRef = useRef<PracticeRecord[]>([]);
  // 同步 ref 守卫：state（isAnalyzing）闭包在异步流程中可能滞后，ref 保证幂等
  const submittingRef = useRef(false);

  // —— 真题整卷状态 ——
  const [realYear, setRealYear] = useState<number>(REAL_EXAM_YEARS.at(-1) ?? 2025);
  const [realTimeLimit, setRealTimeLimit] = useState<number>(EXAM_TIME_LIMIT_MINUTES);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [realMeta, setRealMeta] = useState<ExamPaperMeta | null>(null);
  const [realResult, setRealResult] = useState<MockExamResult | null>(null);
  const [gradingIndex, setGradingIndex] = useState(0);
  const [selfScores, setSelfScores] = useState<Record<string, number>>({});
  const [historyResults, setHistoryResults] = useState<MockExamResult[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  // AI 解析状态
  const [expandedQuestions, setExpandedQuestions] = useState<Set<string>>(new Set());
  const [explanations, setExplanations] = useState<Map<string, AiExplanation>>(new Map());
  const [loadingExplanations, setLoadingExplanations] = useState<Set<string>>(new Set());
  const [explanationErrors, setExplanationErrors] = useState<Set<string>>(new Set());

  const essays = useMemo(() => questions.filter(q => !isChoiceLike(q)), [questions]);
  const [tutorEssay, setTutorEssay] = useState<{ question: PracticeQuestion; userAnswer: string } | null>(null);
  const handleAskTutor = useCallback((question: PracticeQuestion, userAnswer: string) => {
    setTutorEssay({ question, userAnswer });
  }, []);
  const tutorContext: TutorContext | null = useMemo(() => {
    if (!tutorEssay) return null;
    return { type: 'question', question: tutorEssay.question, userAnswer: tutorEssay.userAnswer, subject: config.subject };
  }, [tutorEssay, config.subject]);

  // ==================== 智能组卷：交卷 ====================
  const handleSubmitExam = useCallback(async () => {
    if (submittingRef.current || isAnalyzing || phase === 'result') return;
    submittingRef.current = true;
    clearInterval(timerRef.current);
    setIsAnalyzing(true);
    try {
      const result = analyzeExamResult(questions, userAnswers, startTime, Date.now());
      setExamResult(result);
      setPhase('result');

      const userId = currentUser?.id || 'main';
      const records: PracticeRecord[] = [];
      for (const q of questions) {
        const userAnswer = userAnswers[q.id] || '(未作答)';
        const subjective = isSubjective(q);
        const isCorrect = userAnswer === '(未作答)' ? false : (subjective ? false : checkAnswer(userAnswer, q));
        records.push(await makePracticeRecord(userId, q, userAnswer, isCorrect));
      }
      await db.practiceRecords.bulkAdd(records);
      recordsRef.current = records;

      void flushPendingSync();
      useStudyProgressStore.getState().recordMockExamScore(
        config.subject, result.correct, result.totalQuestions,
      );
      useWrongNoteStore.getState().endSession();

      const diagnosisFailed = await runObjectiveSideEffects(userId, records, questions);
      if (diagnosisFailed > 0) {
        toast.error(`${diagnosisFailed} 道错题的 AI 诊断未完成，已加入重试队列`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '分析失败';
      setError(msg);
      // exam/grading/result 阶段没有 error 文案渲染出口，必须 toast 兜底，否则异常静默
      toast.error(`交卷处理失败：${msg}`);
    } finally {
      submittingRef.current = false;
      setIsAnalyzing(false);
    }
  }, [questions, userAnswers, startTime, currentUser, config.subject, isAnalyzing, phase]);

  // ==================== 真题整卷：交卷 → 自评 ====================
  const handleSubmitRealExam = useCallback(async () => {
    if (submittingRef.current || isAnalyzing || phase !== 'exam' || !realMeta) return;
    submittingRef.current = true;
    clearInterval(timerRef.current);
    setIsAnalyzing(true);
    try {
      const userId = currentUser?.id || 'main';
      const finishedAt = Date.now();

      // 成绩骨架：单选自动判分，大题待自评
      const result = buildRealExamResult({
        id: safeId(),
        userId,
        questions,
        answers: userAnswers,
        meta: realMeta,
        startedAt: startTime,
        finishedAt,
      });
      setRealResult(result);
      await saveExamResult(result);

      // 单选记录即时落库（大题记录在自评完成时写入）
      const choiceQuestions = questions.filter(isChoiceLike);
      const records: PracticeRecord[] = [];
      for (const q of choiceQuestions) {
        const userAnswer = userAnswers[q.id] ?? '';
        const isCorrect = !!userAnswer && checkAnswer(userAnswer, q);
        records.push(await makePracticeRecord(userId, q, userAnswer || '(未作答)', isCorrect));
      }
      if (records.length > 0) {
        await db.practiceRecords.bulkAdd(records);
        recordsRef.current = records;
        void flushPendingSync();
      }
      useWrongNoteStore.getState().endSession();

      const diagnosisFailed = await runObjectiveSideEffects(userId, records, questions);
      if (diagnosisFailed > 0) {
        toast.error(`${diagnosisFailed} 道错题的 AI 诊断未完成，已加入重试队列`);
      }

      // 进入自评（无大题直接出分）
      if (essays.length > 0) {
        setGradingIndex(0);
        setSelfScores({});
        setPhase('grading');
      } else {
        setPhase('result');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '未知错误';
      setError(msg);
      // 交卷失败时 phase 仍停留在 exam，error 文案无处渲染，toast 是唯一反馈通道
      toast.error(`交卷失败：${msg}`);
    } finally {
      submittingRef.current = false;
      setIsAnalyzing(false);
    }
  }, [isAnalyzing, phase, realMeta, questions, userAnswers, startTime, currentUser, essays.length]);

  useEffect(() => {
    handleSubmitRef.current = examMode === 'real' ? handleSubmitRealExam : handleSubmitExam;
  }, [examMode, handleSubmitRealExam, handleSubmitExam]);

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

  // ==================== 开始考试 ====================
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
      setExamMode('smart');
      setQuestions(qs);
      setCurrentIndex(0);
      setUserAnswers({});
      setFlagged(new Set());
      setStartTime(Date.now());
      setPhase('exam');
      setTimeLeft(config.timeLimit ? config.timeLimit * 60 : 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '生成试卷失败');
    } finally {
      setIsLoading(false);
    }
  }, [config, currentUser]);

  const handleStartRealExam = useCallback(async () => {
    if (!currentUser) return;
    setIsLoading(true);
    setError('');
    try {
      const meta = getPaperMeta(realYear);
      if (!meta) {
        setError(`暂不支持 ${realYear} 年真题`);
        return;
      }
      const qs = await generateRealExamPaper(realYear);
      setExamMode('real');
      setRealMeta(meta);
      setRealResult(null);
      setSelfScores({});
      setQuestions(qs);
      setCurrentIndex(0);
      setUserAnswers({});
      setFlagged(new Set());
      setStartTime(Date.now());
      setPhase('exam');
      setTimeLeft(realTimeLimit ? realTimeLimit * 60 : 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '加载真题失败');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, realYear, realTimeLimit]);

  // ==================== 自评流程 ====================
  const commitGrading = useCallback((complete: boolean): MockExamResult | null => {
    if (!realResult) return null;
    const details = realResult.details.map(d => {
      if (d.type !== 'essay') return d;
      const score = selfScores[d.questionId];
      return score !== undefined ? applySelfScore(d, score) : d;
    });
    const next = recalcScores({ ...realResult, details }, complete);
    setRealResult(next);
    void saveExamResult(next).catch(() => toast.error('成绩保存失败'));
    return next;
  }, [realResult, selfScores]);

  const handleFinishGrading = useCallback(async () => {
    if (submittingRef.current) return;
    // 漏评守卫：存在未自评大题时拒绝"完成自评"。若带漏评置 selfGradingComplete=true，
    // 历史页仅对未完成态显示"继续自评"，漏评大题将永久丢失补评机会（只按 0 分展示）。
    // 先保存当前进度再拦截，离开可走"稍后再评"。
    const ungraded = findUngradedEssays(essays.map(e => e.id), selfScores);
    if (ungraded.length > 0) {
      commitGrading(false);
      toast.error(`还有 ${ungraded.length} 道大题未自评，全部评分后才能完成；如需离开请点左上角「稍后再评」，当前进度已保存`);
      return;
    }
    submittingRef.current = true;
    setIsAnalyzing(true);
    try {
      const result = commitGrading(true);
      if (!result || !currentUser) return;

      // 大题记录落库（含 SM-2 与得分字段；判错入错题本，与 AI 评分回写路径一致）
      const userId = currentUser.id || 'main';
      const essayRecords: PracticeRecord[] = [];
      const failedEssayRecords: PracticeRecord[] = [];
      for (const d of result.details) {
        if (d.type !== 'essay' || d.selfScore === undefined || d.isCorrect === null) continue;
        const q = questions.find(qq => qq.id === d.questionId);
        if (!q) continue;
        const record = await makePracticeRecord(userId, q, d.userAnswer || '(未作答)', d.isCorrect, {
          score: d.selfScore,
          maxScore: d.maxScore,
          withSm2: true,
        });
        essayRecords.push(record);
        if (!d.isCorrect) failedEssayRecords.push(record);
      }
      if (essayRecords.length > 0) {
        await db.practiceRecords.bulkAdd(essayRecords);
        void flushPendingSync();
      }

      const wrongStore = useWrongNoteStore.getState();
      let diagnosisFailed = 0;
      for (const record of failedEssayRecords) {
        const ok = await wrongStore.processWrongAnswer(record).catch(() => false);
        if (!ok) diagnosisFailed++;
      }
      if (diagnosisFailed > 0) {
        toast.error(`${diagnosisFailed} 道大题的 AI 诊断未完成，已加入重试队列`);
      }

      useStudyProgressStore.getState().recordMockExamScore(
        '408计算机统考', result.totalScore, result.fullScore,
      );

      setPhase('result');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '未知错误';
      setError(msg);
      // grading 阶段无 error 渲染出口，落库/诊断失败必须 toast 提示
      toast.error(`自评保存失败：${msg}`);
    } finally {
      submittingRef.current = false;
      setIsAnalyzing(false);
    }
  }, [commitGrading, currentUser, questions, essays, selfScores]);

  const handleGradeNav = useCallback((dir: -1 | 1) => {
    commitGrading(false);
    setGradingIndex((i) => Math.min(essays.length - 1, Math.max(0, i + dir)));
  }, [commitGrading, essays.length]);

  const handleResumeGrading = useCallback(async (result: MockExamResult) => {
    setIsLoading(true);
    setError('');
    try {
      const qs = (await loadExamQuestionsById(result.examId))
        .filter(q => isChoiceLike(q) || q.type === 'essay')
        .sort((a, b) => getQuestionNo(a.id) - getQuestionNo(b.id));
      const meta = getPaperMeta(result.year);
      if (qs.length === 0 || !meta) {
        toast.error('真题数据加载失败');
        return;
      }
      setExamMode('real');
      setRealMeta(meta);
      setRealResult(result);
      setQuestions(qs);
      setUserAnswers(Object.fromEntries(result.details.map(d => [d.questionId, d.userAnswer])));
      setSelfScores(Object.fromEntries(
        result.details.filter(d => d.selfScore !== undefined).map(d => [d.questionId, d.selfScore as number]),
      ));
      // 定位第一道未自评大题（details 含单选，需映射到 essays 数组下标）
      const essayList = qs.filter(q => !isChoiceLike(q));
      const firstUngradedId = result.details.find(d => d.type === 'essay' && d.selfScore === undefined)?.questionId;
      const targetIndex = firstUngradedId ? essayList.findIndex(q => q.id === firstUngradedId) : -1;
      setGradingIndex(targetIndex >= 0 ? targetIndex : 0);
      setPhase('grading');
      setActiveTab('real');
    } catch (err: unknown) {
      // 真题 JSON 动态 import 可能失败（离线首载 chunk 等），此前无 catch 会变成 unhandled rejection
      const msg = err instanceof Error ? err.message : '未知错误';
      setError(msg);
      toast.error(`真题数据加载失败：${msg}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ==================== 历史成绩 ====================
  const loadHistory = useCallback(async () => {
    if (!currentUser) return;
    setIsHistoryLoading(true);
    try {
      setHistoryResults(await getExamHistory(currentUser.id));
    } catch {
      toast.error('历史成绩加载失败');
    } finally {
      setIsHistoryLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (activeTab === 'history') void loadHistory();
  }, [activeTab, loadHistory]);

  // 进入模考页即云同步整卷成绩：push 本地 → pull 远端补缺失（换设备恢复历史/续评进度）
  // 失败（离线/未登录）静默降级，本地体验不受影响
  useEffect(() => {
    if (!currentUser) return;
    syncMockExamResultsWithCloud(currentUser.id)
      .then((added) => {
        if (added > 0) void loadHistory();
      })
      .catch(() => { /* 网络错误静默：本地数据照常可用 */ });
  }, [currentUser, loadHistory]);

  const handleDeleteHistory = useCallback(async (id: string) => {
    try {
      await deleteExamResult(id, currentUser?.id || 'main');
      setHistoryResults(prev => prev.filter(r => r.id !== id));
    } catch {
      toast.error('删除失败');
    }
  }, [currentUser]);

  // 进入结果阶段时批量检查缓存（智能组卷结果页 AI 解析用）
  useEffect(() => {
    if (phase !== 'result' || examMode !== 'smart' || questions.length === 0) return;
    let cancelled = false;
    (async () => {
      // 按需加载：aiExplanationService 不进入口 chunk（与 App.tsx 启动清扫同策略）
      const { getCachedExplanationLegacy } = await import('@/services/aiExplanationService');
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
  }, [phase, examMode, questions]);

  const handleAnswer = useCallback((questionId: string, answer: string, _signals?: AnswerBehaviorSignals) => {
    setUserAnswers((prev) => ({ ...prev, [questionId]: answer }));
  }, []);

  const toggleFlag = useCallback((questionId: string) => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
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
      const { getExplanation } = await import('@/services/aiExplanationService');
      const result = await getExplanation({
        questionId: question.id,
        text: question.question,
        options: question.options,
        answer: question.answer,
        subject: question.subject,
        chapter: question.chapter,
        // L0 降本：题库自带解析优先，缺失才调 LLM
        explanation: question.explanation,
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
    } catch (err) {
      // 配额耗尽给出含重置时间的明确文案（对齐 PracticePage），其余错误仍静默标记失败
      if (err instanceof QuotaError) toast.error(err.toUserMessage());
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
    setFlagged(new Set());
    setRealResult(null);
    setSelfScores({});
    setExpandedQuestions(new Set());
    setExplanations(new Map());
    setLoadingExplanations(new Set());
    setExplanationErrors(new Set());
    recordsRef.current = [];
  }, []);

  const answeredCount = Object.keys(userAnswers).length;
  const currentQ = questions[currentIndex];
  const currentEssay = essays[gradingIndex];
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
    <div className="max-w-4xl mx-auto space-y-6 p-6">
      {/* 页面头部 */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate(ROUTES.DASHBOARD)}
          className="p-2 rounded-lg transition-colors hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-steel)' }}
          title="返回我的数据"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-orange-500 to-red-500 text-white">
          <Target size={20} />
        </div>
        <div>
          <h1 className="text-xl font-black" style={{ color: 'var(--color-ink, #111)' }}>模拟考试</h1>
          <p className="text-xs" style={{ color: 'var(--color-steel)' }}>
            {examMode === 'real' && realMeta ? `${realMeta.year} 年 408 真题 · 整卷仿真` : '智能组卷 · 真题整卷 · 历史成绩'}
          </p>
        </div>
      </div>

      {/* 顶部模式 Tab（仅配置阶段可切换） */}
      {phase === 'config' && (
        <div className="flex gap-2 bg-gray-100/70 dark:bg-gray-800/50 p-1 rounded-xl">
          {([
            { key: 'smart' as const, icon: Brain, label: '智能组卷' },
            { key: 'real' as const, icon: FileText, label: '真题整卷' },
            { key: 'history' as const, icon: History, label: '历史成绩' },
          ]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs font-bold transition-all',
                activeTab === tab.key
                  ? 'bg-white dark:bg-gray-900 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300',
              )}
            >
              <tab.icon size={14} />
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* ========== 历史成绩 Tab ========== */}
      {phase === 'config' && activeTab === 'history' && (
        isHistoryLoading ? (
          <div className="flex items-center justify-center py-20">
            <span className="animate-spin w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full" />
          </div>
        ) : (
          <ExamHistoryPanel
            results={historyResults}
            onResume={handleResumeGrading}
            onDelete={handleDeleteHistory}
            onNewExam={() => setActiveTab('real')}
          />
        )
      )}

      {/* ========== 智能组卷配置（原有流程） ========== */}
      {phase === 'config' && activeTab === 'smart' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
          {/* 考试科目 */}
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
              薄弱点选题比例：<span className="text-primary-500">{Math.round((config.weaknessRatio ?? 0) * 100)}%</span>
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

      {/* ========== 真题整卷配置 ========== */}
      {phase === 'config' && activeTab === 'real' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-gradient-to-r from-sky-50 to-indigo-50 dark:from-sky-900/20 dark:to-indigo-900/20">
            <ClipboardList size={16} className="text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
            <div className="text-xs leading-relaxed text-sky-800 dark:text-sky-300">
              按 408 真实卷面整卷作答：<b>40 道单选（80 分）+ 7 道综合应用题（70 分）</b>，满分 150。
              交卷后单选自动判分，大题对照参考答案<b>自评打分</b>（不消耗 AI 配额）。
            </div>
          </div>

          {/* 年份选择 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">选择年份（2009-2025）</label>
            <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
              {REAL_EXAM_YEARS.map(y => {
                const meta = getPaperMeta(y);
                return (
                  <button
                    key={y}
                    onClick={() => setRealYear(y)}
                    title={meta?.note}
                    className={cn(
                      'py-2 rounded-lg text-xs font-bold border transition-all',
                      realYear === y
                        ? 'border-sky-400 bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300'
                        : 'border-gray-100 dark:border-gray-800 text-gray-500 hover:border-sky-200',
                    )}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
            {getPaperMeta(realYear)?.note && (
              <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-2">{getPaperMeta(realYear)?.note}</p>
            )}
          </div>

          {/* 时间限制 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">时间限制</label>
            <div className="flex gap-2">
              {[{ v: 120, l: '120 分钟' }, { v: 150, l: '150 分钟' }, { v: EXAM_TIME_LIMIT_MINUTES, l: '180 分钟（标准）' }, { v: 0, l: '不限时' }].map(opt => (
                <button
                  key={opt.v}
                  onClick={() => setRealTimeLimit(opt.v)}
                  className={cn(
                    'flex-1 py-2.5 rounded-lg text-xs font-medium border transition-all',
                    realTimeLimit === opt.v
                      ? 'border-sky-400 bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300'
                      : 'border-gray-200 dark:border-gray-700 text-gray-500 hover:border-gray-300'
                  )}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-500 text-center">{error}</p>}

          <button
            onClick={handleStartRealExam}
            disabled={isLoading}
            className="w-full py-3 bg-gradient-to-r from-sky-500 to-indigo-500 text-white rounded-xl text-sm font-bold hover:from-sky-600 hover:to-indigo-600 disabled:opacity-40 transition-all flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <Play size={16} />
            )}
            开始整卷模考
          </button>
        </div>
      )}

      {/* ========== 考试阶段 ========== */}
      {phase === 'exam' && currentQ && (
        <div className="space-y-4">
          {/* 考试状态栏 */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="font-bold" style={{ color: 'var(--color-ink, #111)' }}>
                {examMode === 'real' ? `第 ${getQuestionNo(currentQ.id)} 题` : `第 ${currentIndex + 1} 题`}
              </span>
              <span>已答 {answeredCount}/{questions.length}</span>
              {examMode === 'real' && flagged.size > 0 && (
                <span className="flex items-center gap-1 text-amber-500"><Flag size={11} />{flagged.size}</span>
              )}
            </div>
            {timeLeft > 0 ? (
              <div className={cn('flex items-center gap-1.5 font-black tabular-nums', timeLeft < 300 ? 'text-red-500' : 'text-gray-600 dark:text-gray-300')}>
                <Timer size={15} />
                {minutes}:{String(seconds).padStart(2, '0')}
              </div>
            ) : (
              <span className="text-xs text-gray-400">不限时</span>
            )}
          </div>

          {/* 题目卡：真题整卷大题走专用卡片（textarea 常驻可改），其余走 PracticeCard */}
          {examMode === 'real' && !isChoiceLike(currentQ) ? (
            <EssayExamCard
              question={currentQ}
              questionNo={getQuestionNo(currentQ.id)}
              maxScore={realMeta ? getRealExamMaxScore(currentQ, realMeta) : 10}
              value={userAnswers[currentQ.id] || ''}
              flagged={flagged.has(currentQ.id)}
              onChange={(answer) => handleAnswer(currentQ.id, answer)}
              onToggleFlag={() => toggleFlag(currentQ.id)}
            />
          ) : (
            <PracticeCard
              question={currentQ}
              userAnswer={userAnswers[currentQ.id] || ''}
              isAnswered={!!userAnswers[currentQ.id]}
              onAnswer={handleAnswer}
              isExamMode
            />
          )}

          {/* 导航按钮 */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              disabled={currentIndex === 0}
              className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors"
            >
              <ChevronLeft size={14} /> 上一题
            </button>

            {/* 单选题标记按钮（大题标记在题目卡上） */}
            {examMode === 'real' && isChoiceLike(currentQ) && (
              <button
                onClick={() => toggleFlag(currentQ.id)}
                className={cn(
                  'flex items-center gap-1 px-3 py-2 text-xs font-medium border rounded-lg transition-colors',
                  flagged.has(currentQ.id)
                    ? 'border-amber-400 bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400'
                    : 'border-gray-200 dark:border-gray-700 text-gray-400 hover:border-amber-300 hover:text-amber-500',
                )}
              >
                <Flag size={13} /> {flagged.has(currentQ.id) ? '已标记' : '标记'}
              </button>
            )}

            {currentIndex < questions.length - 1 ? (
              <button
                onClick={() => setCurrentIndex((i) => i + 1)}
                className="flex items-center gap-1 px-4 py-2 text-xs font-medium text-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                下一题 <ChevronRight size={14} />
              </button>
            ) : (
              <button
                onClick={handleSubmitRef.current}
                disabled={isAnalyzing}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-40 transition-colors"
              >
                {isAnalyzing ? '分析中...' : '交卷'}
              </button>
            )}
          </div>

          {/* 答题卡（真题整卷）/ 快速导航（智能组卷） */}
          {examMode === 'real' ? (
            <AnswerSheetGrid
              questions={questions}
              answers={userAnswers}
              flagged={flagged}
              currentIndex={currentIndex}
              onSelect={setCurrentIndex}
            />
          ) : (
            <div className="flex flex-wrap gap-1 max-w-[300px] mx-auto">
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
          )}
        </div>
      )}

      {/* ========== 自评对答案阶段（真题整卷） ========== */}
      {phase === 'grading' && currentEssay && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <button
              onClick={() => { commitGrading(false); handleRetry(); setActiveTab('history'); void loadHistory(); }}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
            >
              <ArrowLeft size={13} /> 稍后再评（进度已保存）
            </button>
            <span className="text-xs text-gray-400">
              已评 {Object.keys(selfScores).filter(k => essays.some(e => e.id === k)).length}/{essays.length}
            </span>
          </div>
          <SelfGradingPanel
            question={currentEssay}
            questionNo={getQuestionNo(currentEssay.id)}
            maxScore={realResult?.details.find(d => d.questionId === currentEssay.id)?.maxScore
              ?? (realMeta ? getRealExamMaxScore(currentEssay, realMeta) : 10)}
            userAnswer={userAnswers[currentEssay.id] || ''}
            selfScore={selfScores[currentEssay.id]}
            index={gradingIndex}
            total={essays.length}
            onGrade={(score) => setSelfScores(prev => ({ ...prev, [currentEssay.id]: score }))}
            onPrev={() => handleGradeNav(-1)}
            onNext={() => handleGradeNav(1)}
            onFinish={handleFinishGrading}
            onAskTutor={handleAskTutor}
          />
        </div>
      )}

      {/* ========== 结果阶段：真题整卷 ========== */}
      {phase === 'result' && examMode === 'real' && realResult && (
        <RealExamResultView
          result={realResult}
          year={realResult.year}
          note={realMeta?.note}
          onRetry={handleRetry}
          onBackHome={() => navigate(ROUTES.DASHBOARD)}
        />
      )}

      {/* ========== 结果阶段：智能组卷（原有） ========== */}
      {phase === 'result' && examMode === 'smart' && examResult && (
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
                const isSubj = isSubjective(q);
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

                        {isSubjective(q) && userAns && (
                          <div className="border-t pt-3" style={{ borderColor: 'var(--color-hairline-soft)' }}>
                            {scored ? (
                              <ScoreDisplay
                                score={scored.score}
                                maxScore={scored.maxScore}
                                subScores={scored.subScores}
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

          {/* 重新开始 */}
          <div className="flex items-center gap-3">
            <button
              onClick={handleRetry}
              className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-bold border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              <RotateCcw size={15} /> 再来一套
            </button>
            <button
              onClick={() => navigate(ROUTES.DASHBOARD)}
              className="flex-1 py-3 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 transition-colors"
            >
              返回
            </button>
          </div>
        </div>
      )}

      {/* 自评阶段 AI 辅导抽屉（fixed 定位，不影响布局） */}
      <AITutorDrawer
        context={tutorContext}
        isOpen={!!tutorContext}
        onClose={() => setTutorEssay(null)}
        onToggle={() => setTutorEssay(null)}
      />
    </div>
  );
};
