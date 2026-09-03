import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, TrendingUp,
  AlertTriangle, RotateCcw, BarChart3, Timer,
  Star, Flag, Lightbulb, HelpCircle, Sparkles
} from 'lucide-react';
import { AIChatPanel } from '@/components/ai/AIChatPanel';
import { ExamSubmitConfirmModal } from '@/components/ExamSubmitConfirmModal';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useCheckinStore } from '@/store/useCheckinStore';
import { useUserPreferenceStore } from '@/store/useUserPreferenceStore';
import { PracticeCard } from '@/components/PracticeCard';
import { PassagePane } from '@/components/PassagePane';
import { splitParagraphs } from '@/utils/passage';
import { EXAM_SUBJECTS } from '@/data/questions/subjectsConfig';
import { ROUTES } from '@/constants/routes';
import { getExplanation, getCachedExplanationLegacy, refreshExplanation } from '@/services/aiExplanationService';
import { getNextHint } from '@/services/aiHintService';
import { renderMathHtml } from '@/utils/mathHtml';
import { QuotaError } from '@/services/rag/streamService';
import toast from 'react-hot-toast';
import type { AiExplanation, PracticeQuestion, ErrorGeneTag, AnswerBehaviorSignals } from '@/types';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { ShortcutHelpModal } from '@/components/ShortcutHelpModal';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface QuestionTypeGroup { key: string; label: string }

const TYPE_GROUP_MAP: Record<string, QuestionTypeGroup> = {
  'choice': { key: 'single', label: '单选题' },
  'judgment': { key: 'single', label: '单选题' },
  'multi-choice': { key: 'multi', label: '多选题' },
  'fill-blank': { key: 'fill', label: '填空题' },
  'short-answer': { key: 'essay', label: '简答题' },
  'essay': { key: 'essay', label: '简答题' },
  'math-problem': { key: 'essay', label: '简答题' },
  'translation': { key: 'essay', label: '翻译题' },
  'writing': { key: 'essay', label: '写作题' },
  'match': { key: 'multi', label: '匹配题' },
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
  'translation': '翻译题',
  'writing': '写作题',
  'match': '匹配题',
};

function groupQuestionsByType(questions: PracticeQuestion[]) {
  const groups: { key: string; label: string; items: { question: PracticeQuestion; globalIndex: number }[] }[] = [];
  const groupMap = new Map<string, { key: string; label: string; items: { question: PracticeQuestion; globalIndex: number }[] }>();

  questions.forEach((q, idx) => {
    // 英语真题：按 section 字段细分题型名称
    const section = q.section || '';
    let g: { key: string; label: string };

    if (section.includes('Use of English')) {
      g = { key: 'cloze', label: '完形填空' };
    } else if (section.includes('Reading Comprehension Part A')) {
      g = { key: 'reading-a', label: '阅读理解' };
    } else if (section.includes('Reading Comprehension Part B')) {
      g = { key: 'reading-b', label: '新题型' };
    } else if (section.includes('Translation')) {
      g = { key: 'translation', label: '翻译题' };
    } else if (section.includes('Writing')) {
      g = { key: 'writing', label: '写作题' };
    } else {
      g = TYPE_GROUP_MAP[q.type] || { key: 'other', label: '其他' };
    }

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

/** 从题目 ID 提取原始题号（exam-xxx-047 → 47），失败返回 fallback */
function extractQuestionNum(id: string, fallback: number): number {
  const m = id.match(/-(\d+)$/);
  return m ? parseInt(m[1] ?? '', 10) : fallback;
}

const STOP_WORDS = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from','as',
  'is','are','was','were','be','been','being','have','has','had','do','does','did','will',
  'would','could','should','may','might','can','this','that','these','those','it','its',
  'they','them','their','we','us','our','you','your','he','him','his','she','her','i','me','my',
  'what','which','who','when','where','why','how','all','any','both','each','few','more','most',
  'other','some','such','no','nor','not','only','own','same','so','than','too','very','just',
  'also','then','now','here','there','up','out','if','about','into','through','during','before',
  'after','above','below','between','among','under','again','further','once','upon','because',
  'until','while','although','though','since','unless','whether','either','neither',
]);

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOP_WORDS.has(w));
}

function findBestParagraphIndex(question: string, paragraphs: string[]): number {
  const keywords = extractKeywords(question);
  if (keywords.length === 0) return -1;

  let bestIndex = -1;
  let bestScore = 0;
  paragraphs.forEach((p, idx) => {
    const pLower = p.toLowerCase();
    const score = keywords.reduce((acc, kw) => acc + (pLower.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = idx;
    }
  });
  return bestScore > 0 ? bestIndex : -1;
}

export function PracticePage() {
  const navigate = useNavigate();
  const store = usePracticeStore();
  const weaknessStore = useWrongNoteStore();
  const checkinStore = useCheckinStore();

  const [checkinToast, setCheckinToast] = useState<string | null>(null);
  const autoCheckinDoneRef = useRef(false);

  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);
  const [isExplanationLoading, setIsExplanationLoading] = useState(false);
  const [hints, setHints] = useState<string[]>([]);
  const [hintLevel, setHintLevel] = useState(0);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [recurrenceGenes, setRecurrenceGenes] = useState<ErrorGeneTag[]>([]);
  const { explanationDisplay } = useUserPreferenceStore();
  const [showExplanationPanel, setShowExplanationPanel] = useState(() => {
    if (explanationDisplay === 'always-expand') return true;
    if (explanationDisplay === 'always-collapse') return false;
    return false; // after-submit default
  });
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const autoAdvanceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isExamMode = store.mode === 'exam';
  const isAdmin = useAuthStore(s => s.currentUser?.role === 'admin');

  // 英语阅读模式：从 examId 解析 category
  const examEntry = EXAM_SUBJECTS.find(e => e.id === store.subject);
  const category = examEntry?.category;
  const isEnglish = category === 'english' && isExamMode;

  const sectionPassageMap = useMemo(() => {
    if (!isEnglish) return null;
    const map = new Map<string, { passage: string; passageHtml?: string }>();
    for (const q of store.questions) {
      if (q.section && q.passage && !map.has(q.section)) {
        map.set(q.section, { passage: q.passage, passageHtml: q.passageHtml });
      }
    }
    return map;
  }, [isEnglish, store.questions]);

  const activeSection = store.currentQuestion?.section ?? '';
  const currentPassage = sectionPassageMap?.get(activeSection) ?? null;

  const scrollToParagraphIndex = useMemo(() => {
    if (!isEnglish || !isExamMode || !currentPassage || !store.currentQuestion) return -1;
    const section = store.currentQuestion.section || '';
    if (!section.includes('Reading Comprehension Part A')) return -1;
    const paragraphs = splitParagraphs(currentPassage.passage, currentPassage.passageHtml);
    return findBestParagraphIndex(store.currentQuestion.question || '', paragraphs);
  }, [isEnglish, isExamMode, currentPassage, store.currentQuestion]);

  const handleBlankClick = useCallback((blankNum: number) => {
    const targetIndex = store.questions.findIndex(q =>
      q.id.endsWith(`-${String(blankNum).padStart(3, '0')}`)
    );
    if (targetIndex >= 0) {
      store.goToQuestion(targetIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.questions, store.goToQuestion]);

  // 没有进行中的练习时，跳转回首页
  useEffect(() => {
    if (!store.mode) {
      navigate('/home', { replace: true });
    }
  }, [store.mode, navigate]);

  // 刷题偏好：解析显示方式变更时同步面板状态
  useEffect(() => {
    if (explanationDisplay === 'always-expand') {
      setShowExplanationPanel(true);
    } else if (explanationDisplay === 'always-collapse') {
      setShowExplanationPanel(false);
    }
  }, [explanationDisplay]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.isFinished]);

  // Reset auto-checkin flag when starting a new practice
  useEffect(() => {
    if (!store.isFinished) {
      autoCheckinDoneRef.current = false;
    }
  }, [store.isFinished]);

  // 考试模式下防止误退出
  useEffect(() => {
    if (!isExamMode || store.isFinished) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isExamMode, store.isFinished]);

  const handleNext = () => store.nextQuestion();
  const handlePrev = () => store.prevQuestion();
  const handleRetry = () => { store.reset(); navigate('/home', { replace: true }); };

  const handleBackInExam = useCallback(() => {
    if (isExamMode && !store.isFinished) {
      if (window.confirm('考试尚未结束，确定要离开吗？离开后本次考试成绩将不会保存。')) {
        store.reset();
        navigate('/home', { replace: true });
      }
    } else {
      store.reset();
      navigate('/home', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExamMode, store.isFinished, store.reset, navigate]);

  const handleEarlySubmit = useCallback(() => {
    setShowSubmitConfirm(true);
  }, []);

  const handleConfirmSubmit = useCallback(() => {
    setShowSubmitConfirm(false);
    store.forceSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.forceSubmit]);

  const isAnswered = store.currentQuestion ? !!store.results[store.currentQuestion.id] : false;

  const triggerExplanation = useCallback(async (question: PracticeQuestion) => {
    setIsExplanationLoading(true);
    setAiExplanation(null);
    try {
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
        setAiExplanation({
          id: `exp-${question.id}`,
          questionId: question.id,
          explanation: result.explanation,
          knowledgePoint: '',
          sources: result.sources,
          rawSources: result.rawSources,
          fromCache: result.fromCache,
          createdAt: Date.now(),
          expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
        });
      }
    } catch (err) {
      // 额度超限 —— 明确提示用户，不静默降级
      if (err instanceof QuotaError) {
        toast.error(err.toUserMessage());
      }
      // 其他错误静默降级（已由 getExplanation 内部捕获返回 failed）
    } finally {
      setIsExplanationLoading(false);
    }
  }, []);

  const handleRequestExplanation = useCallback(() => {
    const q = store.currentQuestion;
    if (!q) return;
    triggerExplanation(q);
  }, [store.currentQuestion, triggerExplanation]);

  const triggerRefresh = useCallback(async (question: PracticeQuestion) => {
    setIsExplanationLoading(true);
    setAiExplanation(null);
    try {
      const result = await refreshExplanation({
        questionId: question.id,
        text: question.question,
        options: question.options,
        answer: question.answer,
        subject: question.subject,
        chapter: question.chapter,
        userAnswer: store.results[question.id]?.userAnswer,
      });
      if (!result.failed) {
        setAiExplanation({
          id: `exp-${question.id}`,
          questionId: question.id,
          explanation: result.explanation,
          knowledgePoint: '',
          sources: result.sources,
          rawSources: result.rawSources,
          fromCache: result.fromCache,
          createdAt: Date.now(),
          expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
        });
      }
    } catch (err) {
      // 额度超限 —— 明确提示用户，不静默降级
      if (err instanceof QuotaError) {
        toast.error(err.toUserMessage());
      }
      // 其他错误静默降级（已由 refreshExplanation 内部捕获返回 failed）
    } finally {
      setIsExplanationLoading(false);
    }
  }, [store.results]);

  const handleRefreshExplanation = useCallback(() => {
    const q = store.currentQuestion;
    if (!q) return;
    triggerRefresh(q);
  }, [store.currentQuestion, triggerRefresh]);

  const handleNavigateToTextbook = useCallback((subjectId?: string, _chapter?: string) => {
    const targetSubject = subjectId || '408';
    navigate(`${ROUTES.TEXTBOOK}/${targetSubject}`);
  }, [navigate]);

  const handleRequestHint = useCallback(async () => {
    const q = store.currentQuestion;
    if (!q || hintLevel >= 3) return;

    setIsHintLoading(true);
    try {
      const { settings } = useSettingsStore.getState();
      if (!settings) return;

      const nextLevel = hintLevel + 1;
      const hint = await getNextHint(q, nextLevel, settings);
      if (hint) {
        setHints((prev) => [...prev, hint.hint]);
        setHintLevel(nextLevel);
      }
    } catch (err) {
      // 额度超限 —— 明确提示用户（与解析/刷新的额度处理保持一致）
      if (err instanceof QuotaError) {
        toast.error(err.toUserMessage());
      }
      // 其他错误静默（getNextHint 已返回 null，不推进提示级别）
    } finally {
      setIsHintLoading(false);
    }
  }, [store.currentQuestion, hintLevel]);

  const handleSubmitAnswer = async (questionId: string, answer: string, signals?: AnswerBehaviorSignals) => {
    await store.submitAnswer(questionId, answer, signals);
  };

  // 点击卡片跳过等待直接下一题
  const handleAdvance = useCallback(() => {
    if (autoAdvanceRef.current) { clearTimeout(autoAdvanceRef.current); autoAdvanceRef.current = null; }
    const { currentIndex, questions } = usePracticeStore.getState();
    if (currentIndex < questions.length - 1) {
      store.nextQuestion();
    } else {
      store.finishPractice();
    }
  }, [store]);

  // 键盘快捷键
  useKeyboardShortcuts({
    selectOption: (n) => {
      const q = store.currentQuestion;
      if (!q || !q.options || q.options.length < n) return;
      const opt = q.options[n - 1];
      if (!opt) return;
      const letter = opt.charAt(0);
      // 通过 data 属性触发 PracticeCard 的选项点击
      const btn = document.querySelector(`[data-option-letter="${letter}"]`) as HTMLButtonElement | null;
      btn?.click();
    },
    submitMulti: () => {
      const btn = document.querySelector('[data-multi-submit]') as HTMLButtonElement | null;
      btn?.click();
    },
    prev: handlePrev,
    next: () => {
      if (isExamMode || isAnswered) handleNext();
    },
    toggleBookmark: () => {
      if (!isExamMode && store.currentQuestion) store.toggleBookmark(store.currentQuestion.id);
    },
    toggleMark: () => {
      if (store.currentQuestion) store.toggleMark(store.currentQuestion.id);
    },
    toggleExplanation: () => {
      if (isAnswered && (!isExamMode || isAdmin)) {
        if (!aiExplanation && !isExplanationLoading) handleRequestExplanation();
        setShowExplanationPanel((v) => !v);
      }
    },
    requestHint: () => {
      if (!isAnswered && !isExamMode && hintLevel < 3) handleRequestHint();
    },
    showHelp: () => setShowShortcutHelp(true),
  }, !store.isFinished);

  // submitted 状态短暂展示结果后自动下一题（考试模式无延时立即跳转）
  useEffect(() => {
    if (store.flowPhase !== 'submitted') return;
    const delay = isExamMode ? 0 : 600;
    autoAdvanceRef.current = setTimeout(() => {
      autoAdvanceRef.current = null;
      const { currentIndex, questions } = usePracticeStore.getState();
      if (currentIndex < questions.length - 1) {
        store.nextQuestion();
      } else {
        store.finishPractice();
      }
    }, delay);
    return () => { if (autoAdvanceRef.current) { clearTimeout(autoAdvanceRef.current); autoAdvanceRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.flowPhase, isExamMode]);

  useEffect(() => {
    const q = store.currentQuestion;
    if (!q) return;

    setAiExplanation(null);
    setIsExplanationLoading(false);
    setHints([]);
    setHintLevel(0);
    setIsHintLoading(false);
    setRecurrenceGenes([]);

    const result = store.results[q.id];
    if (result && !result.isCorrect) {
      getCachedExplanationLegacy(q.id).then((cached) => {
        if (cached) setAiExplanation(cached);
      });
      // 错题重做模式下，拉取该题历史错因基因用于复发预警
      if (store.mode === 'wrong-questions') {
        useWrongNoteStore.getState().getGenesByQuestionId(q.id)
          .then(setRecurrenceGenes)
          .catch(() => { /* 查询失败静默降级，不阻塞答题 */ });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.currentIndex, store.results]);

  // ==================== 完成页 ====================
  if (store.isFinished) {
    const modeLabelMap: Record<string, string> = {
      chapter: '章节练习', exam: '历年真题', 'wrong-questions': '错题重做', 'weak-spot': '二轮弱项',
    };
    const modeLabel = modeLabelMap[store.mode || ''] || '练习';
    const correctCount = store.results ? Object.values(store.results).filter((r) => r.isCorrect).length : 0;
    const totalCount = Object.keys(store.results).length;
    const examFinished = store.mode === 'exam';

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
            style={{ backgroundColor: examFinished ? 'var(--color-primary)' : 'var(--color-primary)' }}
          >
            <BarChart3 size={28} className="text-white" />
          </div>

          <h2 className="text-h4 mb-2" style={{ color: 'var(--color-ink)' }}>
            {examFinished ? '考试完成！' : '练习完成！'}
          </h2>
          <p className="text-body-sm mb-6" style={{ color: 'var(--color-steel)' }}>
            {examFinished ? '以下是你的考试成绩' : '以下是你的答题统计'}
          </p>

          {examFinished ? (
            <>
              <div className="flex items-center justify-center gap-8 mb-6">
                <StatDisplay value={`${correctCount}/${totalCount}`} label="得分" color="var(--color-primary)" />
                <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
                <StatDisplay value={totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0} label="正确率" color="var(--color-success)" />
              </div>
              {store.examElapsed > 0 && (
                <p className="text-caption mb-4" style={{ color: 'var(--color-steel)' }}>
                  用时 {formatTime(store.examElapsed)}
                </p>
              )}
            </>
          ) : (
            <div className="flex items-center justify-center gap-8 mb-6">
              <StatDisplay value={totalCount} label="总题数" />
              <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
              <StatDisplay value={correctCount} label="正确" color="var(--color-success)" />
              <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
              <StatDisplay value={totalCount - correctCount} label="错误" color="var(--color-error)" />
            </div>
          )}

          <div className="flex items-center justify-center gap-3">
            <button onClick={handleRetry} className="btn-secondary">
              <RotateCcw size={14} /> {examFinished ? '重新考试' : '重新来'}
            </button>
            {examFinished ? (
              <button onClick={() => navigate('/home')} className="btn-primary">
                返回首页
              </button>
            ) : (
              <button onClick={() => navigate('/wrong-note-summary')} className="btn-primary">
                查看错题分析
              </button>
            )}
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
    const current = store.mode === 'exam' ? extractQuestionNum(q.id, store.currentIndex + 1) : store.currentIndex + 1;
    const modeLabelMap: Record<string, string> = {
      chapter: '章节练习', exam: '历年真题', 'wrong-questions': '错题重做', 'weak-spot': '二轮弱项',
    };
    const modeLabel = modeLabelMap[store.mode || ''] || '练习';
    const adaptiveDifficulty = weaknessStore.getAdaptiveDifficulty();
    const diffLabel = adaptiveDifficulty === 'easy' ? '简单' : adaptiveDifficulty === 'medium' ? '中等' : '困难';
    const dueReviews = weaknessStore.getDueReviews();
    const timeLeft = store.examTimeLimit * 60 - store.examElapsed;
    const timeUrgent = isExamMode && timeLeft < 300;

    const typeLabel = (() => {
      // 英语真题：按 section 字段显示具体题型名称
      const section = q.section || '';
      if (section.includes('Use of English')) return '完形填空';
      if (section.includes('Reading Comprehension Part A')) return '阅读理解';
      if (section.includes('Reading Comprehension Part B')) return '新题型';
      if (section.includes('Translation')) return '翻译题';
      if (section.includes('Writing')) return '写作题';
      return TYPE_LABEL[q.type] || '选择题';
    })();
    const answeredCount = Object.keys(store.results).length;
    const unansweredCount = total - answeredCount;
    const markedCount = store.markedQuestions.size;

    const typeGroups = groupQuestionsByType(store.questions);
    const isBookmarked = store.bookmarks.has(q.id);
    const isMarked = store.markedQuestions.has(q.id);

    return (
      <>
      <div className="flex flex-col" style={{ minHeight: 'calc(100vh - 56px)' }}>
        {/* 顶部栏 */}
        <div className="flex items-center justify-between px-4 py-2 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <div className="flex items-center gap-2">
            <button onClick={handleBackInExam} className="p-1.5 rounded-md transition-colors hover:opacity-80" style={{ color: 'var(--color-steel)' }}>
              <ArrowLeft size={16} />
            </button>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>刷题中心</span>
            <span className="text-caption px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-steel)' }}>{modeLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            {isExamMode && (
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
            {!isExamMode && (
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
            <button
              onClick={() => setShowShortcutHelp(true)}
              className="p-1.5 rounded-md transition-colors hover:opacity-80 text-caption"
              style={{ color: 'var(--color-steel)' }}
              title="键盘快捷键 (Shift+?)"
            >
              ⌨
            </button>
            <button onClick={() => navigate('/settings')} className="p-1.5 rounded-md transition-colors hover:opacity-80" style={{ color: 'var(--color-steel)' }} title="设置">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
          </div>
        </div>

        {/* 三栏主体 */}
        <div className="flex-1 grid overflow-hidden" style={{ gridTemplateColumns: '120px 1fr 220px' }}>
          {/* 左侧栏 — 题号导航（常驻窄边栏，2 列题号） */}
          <div className="border-r overflow-y-auto py-3 px-2" style={{ borderColor: 'var(--color-hairline)' }}>
            <h3 className="text-micro mb-2 px-1" style={{ color: 'var(--color-steel)' }}>题号</h3>
            {typeGroups.map((group) => {
              const firstItem = group.items[0];
              const lastItem = group.items[group.items.length - 1];
              if (!firstItem || !lastItem) return null;
              const firstQ = store.questions[firstItem.globalIndex];
              const lastQ = store.questions[lastItem.globalIndex];
              if (!firstQ || !lastQ) return null;
              const rangeStart = store.mode === 'exam' ? extractQuestionNum(firstQ.id, firstItem.globalIndex + 1) : firstItem.globalIndex + 1;
              const rangeEnd = store.mode === 'exam' ? extractQuestionNum(lastQ.id, lastItem.globalIndex + 1) : lastItem.globalIndex + 1;
              return (
                <div key={group.key} className="mb-3">
                  <div className="text-micro mb-1 px-1" style={{ color: 'var(--color-steel)' }}>
                    {rangeStart.toString().padStart(2, '0')}-{rangeEnd.toString().padStart(2, '0')}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {group.items.map(({ globalIndex }) => {
                      const qForNum = store.questions[globalIndex];
                      if (!qForNum) return null;
                      const num = store.mode === 'exam' ? extractQuestionNum(qForNum.id, globalIndex + 1) : globalIndex + 1;
                      const qId = qForNum.id;
                      const isCurrent = globalIndex === store.currentIndex;
                      const isAnsweredItem = !!store.results[qId];
                      const isMarkedItem = store.markedQuestions.has(qId);

                      let bg = 'transparent';
                      let fg = 'var(--color-ink)';
                      let border = '1px solid var(--color-hairline)';

                      if (isCurrent) {
                        bg = 'var(--color-primary)';
                        fg = 'var(--color-on-dark)';
                        border = '1px solid var(--color-primary)';
                      } else if (isAnsweredItem) {
                        bg = 'var(--card-tint-mint)';
                        fg = 'var(--color-success)';
                        border = '1px solid var(--color-success)';
                      } else if (isMarkedItem) {
                        bg = 'var(--card-tint-yellow)';
                        fg = 'var(--color-charcoal)';
                        border = '1px solid var(--color-charcoal)';
                      }

                      return (
                        <button
                          key={globalIndex}
                          onClick={() => store.goToQuestion(globalIndex)}
                          className="w-full h-7 rounded text-micro font-medium transition-all hover:opacity-80"
                          style={{ backgroundColor: bg, color: fg, border }}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div className="flex flex-col gap-1 mt-3 px-1 text-micro" style={{ color: 'var(--color-steel)' }}>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--color-primary)' }} /> 当前</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--card-tint-mint)', border: '1px solid var(--color-success)' }} /> 已答</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--card-tint-yellow)', border: '1px solid var(--color-charcoal)' }} /> 标记</span>
            </div>
          </div>

          {/* 中间栏 — 题目区 */}
          <div className="flex flex-col flex-1 min-h-0">
            {isEnglish ? (
              <div className="flex-1 grid grid-cols-1 lg:grid-cols-[7fr_5fr] gap-0 overflow-hidden">
                <PassagePane
                  passage={currentPassage?.passage ?? null}
                  passageHtml={currentPassage?.passageHtml}
                  section={activeSection}
                  onBlankClick={handleBlankClick}
                  scrollToParagraphIndex={scrollToParagraphIndex >= 0 ? scrollToParagraphIndex : undefined}
                />
                <div className="overflow-y-auto space-y-4 p-6">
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
                    hidePassage
                    aiExplanation={aiExplanation}
                    isExplanationLoading={isExplanationLoading}
                    onRequestExplanation={handleRequestExplanation}
                    flowPhase={store.flowPhase}
                    lastSubmitCorrect={store.lastSubmitCorrect}
                    onAdvanceToReviewing={handleAdvance}
                    isExamMode={isExamMode}
                    recurrenceGenes={recurrenceGenes}
                    onRefreshExplanation={handleRefreshExplanation}
                    onNavigateToTextbook={handleNavigateToTextbook}
                  />

                  {/* 解析面板 - 独立展示 */}
                  {showExplanationPanel && isAnswered && (!isExamMode || isAdmin) && (
                    <div className="p-4 rounded-lg border animate-slide-down" style={{ backgroundColor: 'var(--card-tint-sky)', borderColor: 'var(--card-tint-sky)' }}>
                      <div className="flex items-center gap-2 mb-3">
                        <Lightbulb size={16} style={{ color: 'var(--color-link-blue)' }} />
                        <h4 className="text-body-sm-bold" style={{ color: 'var(--color-link-blue)' }}>解析</h4>
                        {isExplanationLoading && (
                          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>加载中...</span>
                        )}
                      </div>

                      {aiExplanation ? (
                        <div
                          className="text-body-sm leading-relaxed whitespace-pre-wrap"
                          style={{ color: 'var(--color-ink)' }}
                          dangerouslySetInnerHTML={{ __html: renderMathHtml(aiExplanation.explanation) }}
                        />
                      ) : q.explanation ? (
                        <div
                          className="text-body-sm leading-relaxed"
                          style={{ color: 'var(--color-ink)' }}
                          dangerouslySetInnerHTML={{ __html: renderMathHtml(q.explanation) }}
                        />
                      ) : isExplanationLoading ? (
                        <div className="space-y-2 animate-pulse">
                          <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '80%' }} />
                          <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '60%' }} />
                          <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '70%' }} />
                        </div>
                      ) : (
                        <div>
                          <p className="text-caption mb-2" style={{ color: 'var(--color-steel)' }}>暂无解析内容</p>
                          <button
                            onClick={handleRequestExplanation}
                            className="flex items-center gap-2 px-3 py-2 rounded-md text-caption-bold transition-all hover:scale-[1.01]"
                            style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-link-blue)' }}
                          >
                            <Sparkles size={14} />
                            生成 AI 解析
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 渐进式提示面板 */}
                  {hints.length > 0 && (
                    <div className="rounded-xl border border-yellow-200 dark:border-yellow-800/40 bg-yellow-50/50 dark:bg-yellow-900/10 p-4 space-y-2">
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
              </div>
            ) : (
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
                  flowPhase={store.flowPhase}
                  lastSubmitCorrect={store.lastSubmitCorrect}
                  onAdvanceToReviewing={handleAdvance}
                  isExamMode={isExamMode}
                  recurrenceGenes={recurrenceGenes}
                  onRefreshExplanation={handleRefreshExplanation}
                  onNavigateToTextbook={handleNavigateToTextbook}
                />

                {/* 解析面板 - 独立展示 */}
                {showExplanationPanel && isAnswered && (!isExamMode || isAdmin) && (
                  <div className="mt-4 p-4 rounded-lg border animate-slide-down" style={{ backgroundColor: 'var(--card-tint-sky)', borderColor: 'var(--card-tint-sky)' }}>
                    <div className="flex items-center gap-2 mb-3">
                      <Lightbulb size={16} style={{ color: 'var(--color-link-blue)' }} />
                      <h4 className="text-body-sm-bold" style={{ color: 'var(--color-link-blue)' }}>解析</h4>
                      {isExplanationLoading && (
                        <span className="text-caption" style={{ color: 'var(--color-steel)' }}>加载中...</span>
                      )}
                    </div>

                    {aiExplanation ? (
                      <div
                        className="text-body-sm leading-relaxed whitespace-pre-wrap"
                        style={{ color: 'var(--color-ink)' }}
                        dangerouslySetInnerHTML={{ __html: renderMathHtml(aiExplanation.explanation) }}
                      />
                    ) : q.explanation ? (
                      <div
                        className="text-body-sm leading-relaxed"
                        style={{ color: 'var(--color-ink)' }}
                        dangerouslySetInnerHTML={{ __html: renderMathHtml(q.explanation) }}
                      />
                    ) : isExplanationLoading ? (
                      <div className="space-y-2 animate-pulse">
                        <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '80%' }} />
                        <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '60%' }} />
                        <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '70%' }} />
                      </div>
                    ) : (
                      <div>
                        <p className="text-caption mb-2" style={{ color: 'var(--color-steel)' }}>暂无解析内容</p>
                        <button
                          onClick={handleRequestExplanation}
                          className="flex items-center gap-2 px-3 py-2 rounded-md text-caption-bold transition-all hover:scale-[1.01]"
                          style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-link-blue)' }}
                        >
                          <Sparkles size={14} />
                          生成 AI 解析
                        </button>
                      </div>
                    )}
                  </div>
                )}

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
            )}

            {/* 底部操作栏 - sticky，按场景精简 */}
            <div className="sticky bottom-0 border-t px-6 py-3 flex items-center justify-between" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-background)' }}>
              <button
                onClick={handlePrev}
                disabled={store.currentIndex === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80 disabled:opacity-30"
                style={{ color: 'var(--color-ink)' }}
              >
                <ArrowLeft size={14} /> 上一题
                <span className="text-micro opacity-50 ml-1">←</span>
              </button>

              <div className="flex items-center gap-2">
                {/* 收藏：仅练习模式 */}
                {!isExamMode && (
                  <button
                    onClick={() => store.toggleBookmark(q.id)}
                    className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                    style={{
                      backgroundColor: isBookmarked ? 'var(--card-tint-yellow)' : 'transparent',
                      color: isBookmarked ? 'var(--color-charcoal)' : 'var(--color-steel)',
                    }}
                  >
                    <Star size={14} fill={isBookmarked ? 'currentColor' : 'none'} /> 收藏
                    <span className="text-micro opacity-50 ml-1">Space</span>
                  </button>
                )}
                {/* 标记：练习+考试均可用 */}
                <button
                  onClick={() => store.toggleMark(q.id)}
                  className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                  style={{
                    backgroundColor: isMarked ? 'var(--card-tint-rose)' : 'transparent',
                    color: isMarked ? 'var(--color-error)' : 'var(--color-steel)',
                  }}
                >
                  <Flag size={14} fill={isMarked ? 'currentColor' : 'none'} /> 标记
                  <span className="text-micro opacity-50 ml-1">M</span>
                </button>
                {/* 解析：仅练习模式且已答 */}
                {!isExamMode && isAnswered && (
                  <button
                    onClick={() => {
                      if (!aiExplanation && !isExplanationLoading) handleRequestExplanation();
                      setShowExplanationPanel(!showExplanationPanel);
                    }}
                    disabled={isExplanationLoading}
                    className="flex items-center gap-1 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                    style={{
                      backgroundColor: showExplanationPanel ? 'var(--card-tint-sky)' : 'transparent',
                      color: showExplanationPanel ? 'var(--color-link-blue)' : 'var(--color-steel)',
                    }}
                  >
                    <Lightbulb size={14} /> 解析
                    <span className="text-micro opacity-50 ml-1">E</span>
                  </button>
                )}
                {/* 提示：仅练习模式且未答且未达上限 */}
                {!isExamMode && !isAnswered && hintLevel < 3 && (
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
                    <span className="text-micro opacity-50 ml-1">H</span>
                  </button>
                )}
              </div>

              {isExamMode ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleNext}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    下一题 <ArrowRight size={14} />
                    <span className="text-micro opacity-50 ml-1">→</span>
                  </button>
                  <button
                    onClick={handleEarlySubmit}
                    className="px-4 py-2 rounded-md text-caption-bold text-white transition-all hover:opacity-90"
                    style={{ backgroundColor: 'var(--color-error)' }}
                  >
                    提前交卷
                  </button>
                </div>
              ) : isAnswered && store.flowPhase !== 'submitted' ? (
                store.currentIndex < total - 1 ? (
                  <button onClick={handleNext} className="flex items-center gap-1.5 px-3 py-2 rounded-md text-caption-bold transition-all hover:opacity-80" style={{ color: 'var(--color-primary)' }}>
                    下一题 <ArrowRight size={14} />
                    <span className="text-micro opacity-50 ml-1">→</span>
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
              {!isExamMode && (
                <div className="flex items-center justify-between">
                  <span className="text-caption" style={{ color: 'var(--color-steel)' }}>标记</span>
                  <span className="text-body-sm-bold" style={{ color: 'var(--color-charcoal)' }}>{markedCount} 题</span>
                </div>
              )}
            </div>

            {/* 结束练习 / 提前交卷 按钮 */}
            {isExamMode ? (
              <button
                onClick={handleEarlySubmit}
                className="w-full py-2.5 rounded-md text-caption-bold text-white transition-all hover:opacity-90 mb-6"
                style={{ backgroundColor: 'var(--color-error)' }}
              >
                提前交卷
              </button>
            ) : (
              <button
                onClick={() => store.finishPractice()}
                className="w-full py-2.5 rounded-md text-caption-bold text-white transition-all hover:opacity-90 mb-6"
                style={{ backgroundColor: 'var(--color-primary)' }}
              >
                结束练习
              </button>
            )}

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

      {/* 考试交卷确认弹窗 */}
      <ExamSubmitConfirmModal
        isOpen={showSubmitConfirm}
        answeredCount={answeredCount}
        totalCount={total}
        onConfirm={handleConfirmSubmit}
        onCancel={() => setShowSubmitConfirm(false)}
      />

      <ShortcutHelpModal
        isOpen={showShortcutHelp}
        onClose={() => setShowShortcutHelp(false)}
      />

      <CheckinToast message={checkinToast} />
      </>
    );
  }

  return null;
}

// ==================== 子组件 ====================
function StatDisplay({ value, label, color }: { value: number | string; label: string; color?: string }) {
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
