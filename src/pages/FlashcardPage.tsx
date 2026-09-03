/**
 * 闪卡复习页面
 * 基于 SM-2 算法的间隔重复复习
 * 评分：完全不会(0) → 完全错误(1) → 严重错误(2) → 勉强正确(3) → 正确回忆(4) → 完美回忆(5)
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw, Brain, CheckCircle2, Layers, Sparkles } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { db } from '@/lib/db';
import { getExplanation } from '@/services/aiExplanationService';
import { calculateNextReview, getDueReviews, SM2_QUALITY_LABELS } from '@/services/sm2Service';
import type { PracticeQuestion, SM2Quality, SM2Progress } from '@/types';
import { getQuestionById } from '@/data/questions';

type FlashcardState = 'front' | 'back' | 'explanation';

export default function FlashcardPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const userId = currentUser?.id ?? '';

  const [dueCards, setDueCards] = useState<SM2Progress[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [question, setQuestion] = useState<PracticeQuestion | null>(null);
  const [cardState, setCardState] = useState<FlashcardState>('front');
  const [explanation, setExplanation] = useState<string>('');
  const [isLoadingExplanation, setIsLoadingExplanation] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [userAnswer, setUserAnswer] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);

  // 加载待复习卡片
  useEffect(() => {
    if (!userId) return;
    setIsLoading(true);
    getDueReviews(userId).then(cards => {
      setDueCards(cards);
      setIsLoading(false);
    }).catch(() => setIsLoading(false));
  }, [userId]);

  // 加载当前题目
  useEffect(() => {
    if (dueCards.length === 0 || currentIndex >= dueCards.length) return;
    const card = dueCards[currentIndex];
    if (!card) return;
    const q = getQuestionById(card.questionId);
    setQuestion(q ?? null);
    setCardState('front');
    setUserAnswer('');
    setShowAnswer(false);
    setExplanation('');
  }, [dueCards, currentIndex]);

  const handleFlip = useCallback(() => {
    if (cardState === 'front') {
      setIsFlipping(true);
      setTimeout(() => {
        setCardState('back');
        setShowAnswer(true);
        setIsFlipping(false);
      }, 300);
    }
  }, [cardState]);

  const handleRate = useCallback(async (quality: SM2Quality) => {
    if (!userId || !question) return;

    const currentProgress = dueCards[currentIndex] ?? null;
    const newProgress = calculateNextReview(currentProgress, question.id, quality);

    // 更新 practiceRecords 中的 SM-2 字段（命中最新一条记录，避免更新到历史记录）
    const candidates = await db.practiceRecords
      .where('questionId').equals(question.id)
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
      });
    }

    setCompletedCount(c => c + 1);

    // 下一题
    if (currentIndex + 1 < dueCards.length) {
      setCurrentIndex(i => i + 1);
    } else {
      // 复习完成
      setDueCards([]);
    }
  }, [userId, question, dueCards, currentIndex]);

  const handleShowExplanation = useCallback(async () => {
    if (!question) return;
    setIsLoadingExplanation(true);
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
  }, [question]);

  // 加载中
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sky-500" />
        <p className="text-sm text-gray-500">加载复习卡片...</p>
      </div>
    );
  }

  // 无待复习卡片
  if (dueCards.length === 0 || currentIndex >= dueCards.length) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <div className="text-6xl">🎉</div>
        <h2 className="text-xl font-bold">复习完成！</h2>
        <p className="text-gray-500">
          {completedCount > 0 ? `本轮复习了 ${completedCount} 道题` : '当前没有待复习的卡片'}
        </p>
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

  const currentCard = dueCards[currentIndex];
  if (!currentCard) return null;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* 顶部导航 */}
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Layers className="w-4 h-4" />
          {currentIndex + 1} / {dueCards.length}
        </div>
      </div>

      {/* 进度条 */}
      <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-sky-500 rounded-full transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / dueCards.length) * 100}%` }}
        />
      </div>

      {/* SM-2 状态信息 */}
      <div className="flex items-center gap-4 text-xs text-gray-400">
        <span>EF: {currentCard.efFactor.toFixed(2)}</span>
        <span>间隔: {currentCard.interval}天</span>
        <span>连续正确: {currentCard.repetitions}次</span>
      </div>

      {/* 卡片主体 */}
      <div
        className={cn(
          'bg-[var(--color-surface)] rounded-2xl border border-[var(--color-hairline)] p-6 min-h-[300px]',
          'transition-transform duration-300',
          isFlipping && 'scale-x-0',
        )}
      >
        {/* 题干 */}
        <div className="mb-4">
          <div className="text-xs text-gray-400 mb-2">题干</div>
          <div className="text-sm leading-relaxed whitespace-pre-wrap">
            {question?.question ?? '加载中...'}
          </div>
        </div>

        {/* 正面：用户作答区 */}
        {cardState === 'front' && (
          <div className="mt-6">
            <textarea
              value={userAnswer}
              onChange={e => setUserAnswer(e.target.value)}
              placeholder="输入你的答案..."
              className="w-full h-24 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
            <button
              onClick={handleFlip}
              className="mt-3 w-full py-2.5 bg-sky-500 text-white rounded-lg hover:bg-sky-600 transition-colors flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> 翻转查看答案
            </button>
          </div>
        )}

        {/* 背面：显示答案 + 评分 */}
        {cardState === 'back' && showAnswer && (
          <div className="mt-6 space-y-4">
            <div className="p-4 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
              <div className="text-xs text-green-600 dark:text-green-400 mb-1 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> 正确答案
              </div>
              <div className="text-sm font-medium">{question?.answer ?? '-'}</div>
            </div>

            {userAnswer && (
              <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700">
                <div className="text-xs text-gray-500 mb-1">你的答案</div>
                <div className="text-sm">{userAnswer}</div>
              </div>
            )}

            {/* SM-2 评分按钮 */}
            <div>
              <div className="text-xs text-gray-400 mb-2">评估掌握程度</div>
              <div className="grid grid-cols-3 gap-2">
                {([0, 1, 2, 3, 4, 5] as SM2Quality[]).map(q => {
                  const meta = SM2_QUALITY_LABELS[q];
                  return (
                    <button
                      key={q}
                      onClick={() => handleRate(q)}
                      className={cn(
                        'py-2 px-3 rounded-lg border text-xs font-medium transition-all',
                        'hover:scale-[1.02] active:scale-[0.98]',
                        'border-gray-200 dark:border-gray-700',
                        meta.color,
                      )}
                    >
                      {meta.emoji} {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI 解析按钮 */}
            <button
              onClick={handleShowExplanation}
              disabled={isLoadingExplanation}
              className="w-full py-2 border border-purple-300 dark:border-purple-700 text-purple-600 dark:text-purple-400 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-900/20 transition-colors flex items-center justify-center gap-2 text-sm"
            >
              {isLoadingExplanation ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-500" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI 解析
            </button>
          </div>
        )}

        {/* 解析视图 */}
        {cardState === 'explanation' && (
          <div className="mt-6 space-y-3">
            <div className="p-4 rounded-lg bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
              <div className="text-xs text-purple-600 dark:text-purple-400 mb-2 flex items-center gap-1">
                <Brain className="w-3 h-3" /> AI 解析
              </div>
              <div className="text-sm leading-relaxed whitespace-pre-wrap">{explanation}</div>
            </div>

            {/* 回到评分 */}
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
