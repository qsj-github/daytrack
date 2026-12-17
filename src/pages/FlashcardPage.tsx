/**
 * 闪卡复习页面（Anki 极简风）
 * 基于 SM-2 算法的间隔重复复习
 * 正面：题干（公式）+ 选项点选（点击选项即翻面）；背面：正确项标绿、错选项标红
 * + 4 档自评（忘了/模糊/良好/简单，内部映射 SM-2 quality 0/3/4/5）；AI 解析为次要入口。
 * 仅收录背诵记忆类科目（FLASHCARD_SUBJECTS），数学/英语等理解类科目不进闪卡。
 * 快捷键：空格翻面，1-4 评分。
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Brain, CheckCircle2, Sparkles } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { db } from '@/lib/db';
import { calculateNextReview, getDueReviews } from '@/services/sm2Service';
import { FLASHCARD_SUBJECTS } from '@/services/subjectConstants';
import type { PracticeQuestion, SM2Quality, SM2Progress } from '@/types';
import { getQuestionById, initQuestionBank } from '@/data/questions';
import { renderMathHtml } from '@/utils/mathHtml';
import { parseOptionLabel } from '@/utils/optionText';

type FlashcardState = 'front' | 'back' | 'explanation';

/** 题目已解析但未过科目过滤的中间态 */
type ResolvedCard = SM2Progress & { question: PracticeQuestion | null };

/** 牌组卡片：组牌时已按科目白名单过滤，question 必非空 */
type DeckCard = SM2Progress & { question: PracticeQuestion };

/** 4 档评分 → SM-2 六档 quality 映射 */
const RATING_OPTIONS: { quality: SM2Quality; label: string; classes: string }[] = [
  { quality: 0, label: '忘了', classes: 'bg-red-500 hover:bg-red-600 text-white' },
  { quality: 3, label: '模糊', classes: 'bg-amber-500 hover:bg-amber-600 text-white' },
  { quality: 4, label: '良好', classes: 'bg-green-500 hover:bg-green-600 text-white' },
  { quality: 5, label: '简单', classes: 'bg-sky-500 hover:bg-sky-600 text-white' },
];

export default function FlashcardPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const userId = currentUser?.id ?? '';

  const [deck, setDeck] = useState<DeckCard[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [cardState, setCardState] = useState<FlashcardState>('front');
  const [explanation, setExplanation] = useState<string>('');
  const [isLoadingExplanation, setIsLoadingExplanation] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // 组牌：题库 JSON 为异步懒加载，必须先等 initQuestionBank 完成再解析题目，
  // 否则同步查找返回 undefined 会误判题目缺失；整副牌一次性预解析，
  // 切卡时无异步窗口，也避免了逐卡 effect 不清空旧题导致的串卡
  useEffect(() => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setLoadError(false);
    setIsLoading(true);
    (async () => {
      await initQuestionBank();
      const cards = await getDueReviews(userId);
      const resolved: ResolvedCard[] = cards.map(c => ({
        ...c,
        question: getQuestionById(c.questionId) ?? null,
      }));
      const inScope = resolved.filter(
        (c): c is DeckCard => c.question !== null && FLASHCARD_SUBJECTS.includes(c.question.subject),
      );
      if (cancelled) return;
      setDeck(inScope);
      setSkippedCount(resolved.length - inScope.length);
      setIsLoading(false);
    })().catch((err) => {
      console.error('[闪卡] 组牌失败:', err);
      if (!cancelled) {
        setLoadError(true);
        setIsLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [userId]);

  const goNext = useCallback(() => {
    setCardState('front');
    setExplanation('');
    setSelectedLetter(null);
    if (currentIndex + 1 < deck.length) {
      setCurrentIndex(i => i + 1);
    } else {
      setDeck([]);
    }
  }, [currentIndex, deck.length]);

  const flipToBack = useCallback(() => {
    setIsFlipping(true);
    setTimeout(() => {
      setCardState('back');
      setIsFlipping(false);
    }, 300);
  }, []);

  const handleFlip = useCallback(() => {
    if (cardState !== 'front' || isFlipping) return;
    flipToBack();
  }, [cardState, isFlipping, flipToBack]);

  /** 点选选项：记住所选并翻面，背面标出正误 */
  const handleSelectOption = useCallback((letter: string) => {
    if (cardState !== 'front' || isFlipping) return;
    setSelectedLetter(letter);
    flipToBack();
  }, [cardState, isFlipping, flipToBack]);

  const handleRate = useCallback(async (quality: SM2Quality) => {
    if (!userId) return;
    const currentCard = deck[currentIndex];
    if (!currentCard) return;

    const newProgress = calculateNextReview(currentCard, currentCard.question.id, quality);

    // 更新 practiceRecords 中的 SM-2 字段（命中最新一条记录，避免更新到历史记录）
    const candidates = await db.practiceRecords
      .where('questionId').equals(currentCard.question.id)
      .filter(r => r.userId === userId)
      .sortBy('answeredAt');
    const existing = candidates.length > 0 ? candidates[candidates.length - 1] : undefined;

    if (existing) {
      await db.practiceRecords.update(existing.id, {
        sm2EfFactor: newProgress.efFactor,
        sm2Interval: newProgress.interval,
        sm2Repetitions: newProgress.repetitions,
        sm2LastQuality: quality,
        nextReviewAt: newProgress.nextReviewAt,
        lastReviewedAt: Date.now(),
        reviewedCount: (existing.reviewedCount ?? 0) + 1,
        // 重新进入上行同步 outbox：服务端按 lastReviewedAt LWW 合并复习状态，
        // 换设备拉取后复习进度恢复（下行同样按该键收敛，见 practicePull）
        syncStatus: 'pending',
        // 就地追加复习历史（保留最近 50 条），SM-2 状态演变可追溯
        reviewHistory: [
          ...(existing.reviewHistory ?? []).slice(-49),
          { at: Date.now(), quality, interval: newProgress.interval },
        ],
      });
    }

    setCompletedCount(c => c + 1);
    goNext();
  }, [userId, deck, currentIndex, goNext]);

  const handleShowExplanation = useCallback(async () => {
    const currentCard = deck[currentIndex];
    if (!currentCard) return;
    const question = currentCard.question;
    setIsLoadingExplanation(true);
    try {
      // 按需加载：aiExplanationService 不进入口 chunk（与 App.tsx 启动清扫同策略）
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
        setExplanation(result.explanation);
      } else {
        setExplanation('解析加载失败');
      }
      setCardState('explanation');
    } catch {
      setExplanation('解析加载失败');
      setCardState('explanation');
    }
    setIsLoadingExplanation(false);
  }, [deck, currentIndex]);

  // 键盘快捷键：空格翻面，1-4 评分（Anki 惯例，不增加可见元素）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLoading || deck.length === 0 || currentIndex >= deck.length) return;
      const target = e.target;
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        handleFlip();
        return;
      }
      if (cardState === 'back') {
        const option = RATING_OPTIONS[['1', '2', '3', '4'].indexOf(e.key)];
        if (option) void handleRate(option.quality);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLoading, deck, currentIndex, cardState, handleFlip, handleRate]);

  // 加载中
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sky-500" />
        <p className="text-sm text-gray-500">加载复习卡片...</p>
      </div>
    );
  }

  // 题库/数据库加载失败：区别于"没有待复习卡片"，给出重试入口
  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <p className="text-sm text-gray-500">题库加载失败，无法组牌</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-sky-500 text-white rounded-lg hover:bg-sky-600 transition-colors text-sm"
        >
          刷新重试
        </button>
      </div>
    );
  }

  // 无待复习卡片 / 本轮完成
  if (deck.length === 0 || currentIndex >= deck.length) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <div className="text-6xl">🎉</div>
        <h2 className="text-xl font-bold">复习完成！</h2>
        <p className="text-gray-500">
          {completedCount > 0 ? `本轮复习了 ${completedCount} 道题` : '当前没有待复习的卡片'}
        </p>
        {skippedCount > 0 && (
          <p className="text-xs text-gray-400">
            另有 {skippedCount} 张卡片不在闪卡范围（科目不适用或已失效）
          </p>
        )}
        <div className="flex gap-3 mt-4">
          <button
            onClick={() => navigate('/practice')}
            className="px-4 py-2 bg-sky-500 text-white rounded-lg hover:bg-sky-600 transition-colors"
          >
            去刷题
          </button>
          <button
            onClick={() => navigate('/wrong-note-summary')}
            className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            错题本
          </button>
        </div>
      </div>
    );
  }

  const currentCard = deck[currentIndex];
  if (!currentCard) return null;
  const question = currentCard.question;
  const stemHtml = renderMathHtml(question.question);
  // 配图规则：题干已引用的不重复渲染；答案文本引用的（解答配图）不得出现在正面泄题
  const relatedFigures = (question.relatedImages ?? []).filter(
    src => !stemHtml.includes(src) && !(question.answer ?? '').includes(src),
  );

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* 顶部导航：返回 + 进度计数 */}
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <span className="text-sm text-gray-500">{currentIndex + 1} / {deck.length}</span>
      </div>

      {/* 进度条 */}
      <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-sky-500 rounded-full transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / deck.length) * 100}%` }}
        />
      </div>

      {/* 卡片主体 */}
      <div
        className={cn(
          'bg-[var(--color-surface)] rounded-2xl border border-[var(--color-hairline)] p-6 min-h-[300px]',
          'transition-transform duration-300',
          isFlipping && 'scale-x-0',
        )}
      >
        {/* 题干（公式 + 图片由 renderMathHtml 渲染）；空串/脏数据兜底，避免整卡空白 */}
        {stemHtml ? (
          <div
            className="text-base leading-relaxed [&_.katex]:text-[1.05em]"
            dangerouslySetInnerHTML={{ __html: stemHtml }}
          />
        ) : (
          <p className="text-sm text-gray-400">（题干缺失）</p>
        )}

        {/* 题干配图（relatedFigures 已排除题干内嵌图与解答配图） */}
        {relatedFigures.length > 0 && (
          <div className="mt-4 space-y-2">
            {relatedFigures.map((src, idx) => (
              <div key={`${idx}-${src}`} className="flex justify-center">
                <img
                  src={src}
                  alt="题目配图"
                  loading="lazy"
                  className="max-w-full rounded-lg border border-[var(--color-hairline)]"
                  style={{ maxHeight: '60vh', objectFit: 'contain' }}
                />
              </div>
            ))}
          </div>
        )}

        {/* 选择题选项：正面可点选（点击即翻面）；背面正确项标绿、错选项标红 */}
        {question.options && question.options.length > 0 && (
          <div className="mt-4 space-y-1">
            {question.options.map(opt => {
              const { letter, text: optionText } = parseOptionLabel(opt);
              // 仅当答案是可判定的单字母时才做行级正误标色（多选/多空/脏数据答案只展示原文）
              const feedbackOn = /^[A-H]$/.test((question.answer ?? '').trim().toUpperCase());
              const isCorrect = feedbackOn && letter.trim().toUpperCase() === (question.answer ?? '').trim().charAt(0).toUpperCase();
              const isSelected = feedbackOn && selectedLetter === letter;
              const rowClass = cardState === 'front'
                ? 'hover:bg-gray-50 dark:hover:bg-gray-800/60 cursor-pointer'
                : isCorrect
                  ? 'bg-green-50 dark:bg-green-900/20'
                  : isSelected
                    ? 'bg-red-50 dark:bg-red-900/20'
                    : feedbackOn
                      ? 'opacity-60'
                      : '';
              const badgeClass = cardState === 'front'
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                : isCorrect
                  ? 'bg-green-500 text-white'
                  : isSelected
                    ? 'bg-red-500 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-400';
              const content = (
                <>
                  <span className={cn('shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium', badgeClass)}>
                    {letter}
                  </span>
                  <span
                    className="leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: renderMathHtml(optionText) }}
                  />
                </>
              );
              return cardState === 'front' ? (
                <button
                  key={opt}
                  type="button"
                  data-option-row={letter}
                  onClick={() => handleSelectOption(letter)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-lg px-3 py-2 -mx-3 text-left text-sm transition-colors',
                    rowClass,
                  )}
                >
                  {content}
                </button>
              ) : (
                <div
                  key={opt}
                  data-option-row={letter}
                  className={cn('flex items-start gap-3 rounded-lg px-3 py-2 -mx-3 text-sm transition-colors', rowClass)}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}

        {/* 正面：显示答案 */}
        {cardState === 'front' && (
          <button
            onClick={handleFlip}
            className="mt-8 w-full py-3 bg-sky-500 text-white rounded-xl hover:bg-sky-600 transition-colors text-sm font-medium"
          >
            显示答案
          </button>
        )}

        {/* 背面：正确答案 + 评分 */}
        {cardState === 'back' && (
          <div className="mt-6 space-y-6">
            <div className="p-4 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
              <div className="text-xs text-green-600 dark:text-green-400 mb-1 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> 正确答案
              </div>
              <div
                className="text-sm font-medium leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }}
              />
            </div>

            <div>
              <div className="text-xs text-gray-400 mb-2 text-center">回想起了多少？</div>
              <div className="grid grid-cols-4 gap-2">
                {RATING_OPTIONS.map(({ quality, label, classes }) => (
                  <button
                    key={quality}
                    onClick={() => handleRate(quality)}
                    className={cn('py-3 rounded-xl text-sm font-medium transition-colors', classes)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* AI 解析（次要入口，弱化为文字链接） */}
            <button
              onClick={handleShowExplanation}
              disabled={isLoadingExplanation}
              className="w-full py-1 text-xs text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-colors flex items-center justify-center gap-1"
            >
              {isLoadingExplanation ? (
                <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-purple-400" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              查看解析
            </button>
          </div>
        )}

        {/* 解析视图 */}
        {cardState === 'explanation' && (
          <div className="mt-6 space-y-4">
            <div className="p-4 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
              <div className="text-xs text-purple-600 dark:text-purple-400 mb-2 flex items-center gap-1">
                <Brain className="w-3 h-3" /> 解析
              </div>
              <div
                className="text-sm leading-relaxed [&_.katex-display]:my-2"
                dangerouslySetInnerHTML={{ __html: renderMathHtml(explanation) }}
              />
            </div>
            <button
              onClick={() => setCardState('back')}
              className="w-full py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm"
            >
              返回评分
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
