import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PracticeCard } from '@/components/PracticeCard';
import { getQuestionById } from '@/data/questions';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { inferQuality, type InferenceInput } from '@/utils/reviewInference';
import { renderMathHtml } from '@/utils/mathHtml';
import type { PracticeRecord } from '@/types';

/** 判断题目是否为选择题类型 */
function isChoiceQuestion(type?: string): boolean {
  return type === 'choice' || type === 'single-choice' || type === 'multi-choice' || type === 'judgment';
}

interface ReviewFocusViewProps {
  reviewQueue: PracticeRecord[];
  onBackToOverview: () => void;
  onBackToSearch: () => void;
}

const AUTO_ADVANCE_MS = 1200;

/** 科目短标签 — 用于题号导航栏的科目分组标记 */
const SUBJECT_SHORT: Record<string, string> = {
  '408计算机统考': '408',
  'data-structures': 'DS',
  'computer-network': '网络',
  'computer-organization': '组成',
  '操作系统': 'OS',
  '考研数学': '数学',
};

export default function ReviewFocusView({
  reviewQueue,
  onBackToOverview,
  onBackToSearch,
}: ReviewFocusViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [expandedExplanations, setExpandedExplanations] = useState<Set<string>>(new Set());
  const [answerStartTimes, setAnswerStartTimes] = useState<Record<string, number>>({});
  const [viewedExplanationIds, setViewedExplanationIds] = useState<Set<string>>(new Set());
  const [completed, setCompleted] = useState(false);
  const [completionStats, setCompletionStats] = useState({ total: 0, correct: 0, elapsed: 0 });

  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewStartTimeRef = useRef(Date.now());
  const containerRef = useRef<HTMLDivElement>(null);

  const markAsReviewed = useWrongNoteStore((s) => s.markAsReviewed);

  const currentRecord = reviewQueue[currentIndex];
  const question = currentRecord ? getQuestionById(currentRecord.questionId) : undefined;
  const isCurrentChoice = question ? isChoiceQuestion(question.type) : false;
  const isAnswered = currentRecord ? answeredIds.has(currentRecord.id) : false;
  const isRevealed = currentRecord ? revealedIds.has(currentRecord.id) : false;

  // 记录每题开始时间
  useEffect(() => {
    if (currentRecord && !answerStartTimes[currentRecord.id]) {
      setAnswerStartTimes((prev) => ({ ...prev, [currentRecord.id]: Date.now() }));
    }
  }, [currentRecord?.id]);

  // 自动跳转逻辑
  const scheduleAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
    }
    autoAdvanceTimerRef.current = setTimeout(() => {
      if (currentIndex < reviewQueue.length - 1) {
        setCurrentIndex((i) => i + 1);
      } else {
        const correctCount = reviewQueue.filter((r) => answeredIds.has(r.id) && r.isCorrect).length;
        setCompletionStats({
          total: reviewQueue.length,
          correct: correctCount,
          elapsed: Date.now() - reviewStartTimeRef.current,
        });
        setCompleted(true);
      }
    }, AUTO_ADVANCE_MS);
  }, [currentIndex, reviewQueue.length, answeredIds]);

  const cancelAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    };
  }, []);

  // 键盘快捷键
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (completed) return;
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (currentIndex < reviewQueue.length - 1) {
          cancelAutoAdvance();
          setCurrentIndex((i) => i + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIndex > 0) {
          cancelAutoAdvance();
          setCurrentIndex((i) => i - 1);
        }
      } else if (e.key === ' ' && !isCurrentChoice) {
        e.preventDefault();
        if (currentRecord) {
          if (revealedIds.has(currentRecord.id)) {
            setExpandedExplanations((prev) => {
              const next = new Set(prev);
              if (next.has(currentRecord.id)) {
                next.delete(currentRecord.id);
              } else {
                next.add(currentRecord.id);
              }
              return next;
            });
          } else {
            handleReveal();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, reviewQueue.length, completed, isCurrentChoice, currentRecord?.id, revealedIds]);

  // 触摸手势
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const deltaY = Math.abs(e.changedTouches[0].clientY - touchStartRef.current.y);
    touchStartRef.current = null;

    if (deltaY > 50) return;
    if (Math.abs(deltaX) < 50) return;

    if (deltaX < 0 && currentIndex < reviewQueue.length - 1) {
      cancelAutoAdvance();
      setCurrentIndex((i) => i + 1);
    } else if (deltaX > 0 && currentIndex > 0) {
      cancelAutoAdvance();
      setCurrentIndex((i) => i - 1);
    }
  };

  // 选择题答题
  const handleAnswer = (questionId: string, answer: string) => {
    if (!currentRecord) return;
    setUserAnswers((prev) => ({ ...prev, [currentRecord.id]: answer }));
    setAnsweredIds((prev) => new Set(prev).add(currentRecord.id));

    const elapsedMs = Date.now() - (answerStartTimes[currentRecord.id] || Date.now());
    const q = getQuestionById(questionId);
    if (q) {
      const input: InferenceInput = {
        isCorrect: answer === currentRecord.correctAnswer,
        elapsedMs,
        viewedExplanation: false,
      };
      const quality = inferQuality(q.type, input);
      markAsReviewed(currentRecord.id, quality);
    }

    scheduleAutoAdvance();
  };

  // 非选择题显示答案
  const handleReveal = () => {
    if (!currentRecord) return;
    setRevealedIds((prev) => new Set(prev).add(currentRecord.id));
    setViewedExplanationIds((prev) => new Set(prev).add(currentRecord.id));

    const quality = inferQuality('essay', {
      isCorrect: false,
      elapsedMs: Date.now() - (answerStartTimes[currentRecord.id] || Date.now()),
      viewedExplanation: true,
    });
    markAsReviewed(currentRecord.id, quality);

    scheduleAutoAdvance();
  };

  // 非选择题跳过
  const handleSkip = () => {
    if (!currentRecord) return;
    setAnsweredIds((prev) => new Set(prev).add(currentRecord.id));

    const quality = inferQuality('essay', {
      isCorrect: false,
      elapsedMs: Date.now() - (answerStartTimes[currentRecord.id] || Date.now()),
      viewedExplanation: false,
    });
    markAsReviewed(currentRecord.id, quality);

    scheduleAutoAdvance();
  };

  const handleExpandExplanation = () => {
    if (!currentRecord) return;
    cancelAutoAdvance();
    setExpandedExplanations((prev) => new Set(prev).add(currentRecord.id));
    setViewedExplanationIds((prev) => new Set(prev).add(currentRecord.id));
  };

  const goToQuestion = (index: number) => {
    cancelAutoAdvance();
    setCurrentIndex(index);
  };

  // 完成页
  if (completed) {
    const minutes = Math.round(completionStats.elapsed / 60000);
    const accuracy = completionStats.total > 0
      ? Math.round((completionStats.correct / completionStats.total) * 100)
      : 0;

    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="text-center space-y-6 max-w-sm"
        >
          <div className="text-6xl">🎉</div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            复习完成！
          </h2>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold text-blue-600">{completionStats.total}</div>
              <div className="text-xs text-gray-500">总题数</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{accuracy}%</div>
              <div className="text-xs text-gray-500">正确率</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-purple-600">{minutes}min</div>
              <div className="text-xs text-gray-500">用时</div>
            </div>
          </div>
          <div className="flex gap-3 justify-center">
            <button
              onClick={onBackToOverview}
              className="px-6 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            >
              返回概览
            </button>
            <button
              onClick={() => {
                setCompleted(false);
                setCurrentIndex(0);
                setAnsweredIds(new Set());
                setRevealedIds(new Set());
                setUserAnswers({});
                setExpandedExplanations(new Set());
                setAnswerStartTimes({});
                setViewedExplanationIds(new Set());
                reviewStartTimeRef.current = Date.now();
              }}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
            >
              再刷一轮
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!currentRecord || !question) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6">
        <div className="text-gray-500 dark:text-gray-400 text-center">
          <div className="text-4xl mb-2">📋</div>
          <p>暂无待复习题目</p>
        </div>
        <button
          onClick={onBackToOverview}
          className="mt-4 px-6 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          返回概览
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="flex flex-col h-full"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* 顶部：题号导航栏 */}
      <div className="flex-shrink-0 px-4 py-3 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-500">
            {currentIndex + 1} / {reviewQueue.length}
          </span>
          <div className="flex gap-2">
            <button
              onClick={onBackToSearch}
              className="text-xs px-3 py-1 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            >
              管理
            </button>
            <button
              onClick={onBackToOverview}
              className="text-xs px-3 py-1 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            >
              概览
            </button>
          </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
          {reviewQueue.map((record, idx) => {
            const isDone = answeredIds.has(record.id) || revealedIds.has(record.id);
            const isCurrent = idx === currentIndex;
            // 科目切换标记：与前一题不同科目时显示
            const showSubjectLabel = idx === 0 || record.subject !== reviewQueue[idx - 1].subject;
            const subjectLabel = SUBJECT_SHORT[record.subject] || record.subject.slice(0, 2);
            return (
              <div key={record.id} className="flex items-center flex-shrink-0">
                {showSubjectLabel && (
                  <span className="text-[9px] font-bold text-gray-400 dark:text-gray-500 mr-0.5 whitespace-nowrap">
                    {subjectLabel}
                  </span>
                )}
                <button
                  onClick={() => goToQuestion(idx)}
                  className={`w-7 h-7 rounded-full text-[11px] font-medium transition-all ${
                    isCurrent
                      ? 'bg-blue-600 text-white ring-2 ring-blue-300 dark:ring-blue-800'
                      : isDone
                        ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  {idx + 1}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 中间：题目内容 */}
      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentRecord.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
            className="p-4"
          >
            {isCurrentChoice ? (
              <PracticeCard
                question={question}
                onAnswer={handleAnswer}
                isAnswered={isAnswered}
                userAnswer={userAnswers[currentRecord.id]}
                flowPhase={isAnswered ? 'reviewing' : 'idle'}
              />
            ) : (
              <div className="space-y-4">
                <div className="bg-white dark:bg-gray-900 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700">
                  <div
                    className="text-gray-800 dark:text-gray-200 text-base leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: renderMathHtml(question.question) }}
                  />
                  {question.options && question.options.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {question.options.map((opt, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-gray-50 dark:bg-gray-800 text-sm text-gray-700 dark:text-gray-300"
                          dangerouslySetInnerHTML={{ __html: renderMathHtml(opt) }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {!isRevealed ? (
                  <div className="flex gap-3">
                    <button
                      onClick={handleReveal}
                      className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors"
                    >
                      显示答案
                    </button>
                    <button
                      onClick={handleSkip}
                      className="px-6 py-3 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 rounded-xl font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                      跳过
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4 border border-green-200 dark:border-green-800">
                      <div className="text-sm font-medium text-green-700 dark:text-green-400 mb-1">
                        参考答案
                      </div>
                      <div
                        className="text-gray-800 dark:text-gray-200 text-sm"
                        dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }}
                      />
                    </div>

                    {question.explanation && (
                      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                        <button
                          onClick={handleExpandExplanation}
                          className="w-full px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between"
                        >
                          <span>📖 解析</span>
                          <span className="text-gray-400">
                            {expandedExplanations.has(currentRecord.id) ? '▲' : '▼'}
                          </span>
                        </button>
                        {expandedExplanations.has(currentRecord.id) && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            className="px-4 pb-4"
                          >
                            <div
                              className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed"
                              dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
                            />
                          </motion.div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* 底部：导航 */}
      <div className="flex-shrink-0 px-4 py-3 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <button
            onClick={() => goToQuestion(Math.max(0, currentIndex - 1))}
            disabled={currentIndex === 0}
            className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 disabled:opacity-30 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            ← 上一题
          </button>
          <div className="flex gap-2">
            <span className="text-xs text-gray-400 self-center hidden sm:inline">
              ← → 切题 · Space 显示答案
            </span>
          </div>
          {currentIndex < reviewQueue.length - 1 ? (
            <button
              onClick={() => goToQuestion(currentIndex + 1)}
              className="px-4 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors"
            >
              下一题 →
            </button>
          ) : (
            <button
              onClick={() => {
                const correctCount = reviewQueue.filter((r) => answeredIds.has(r.id) && r.isCorrect).length;
                setCompletionStats({
                  total: reviewQueue.length,
                  correct: correctCount,
                  elapsed: Date.now() - reviewStartTimeRef.current,
                });
                setCompleted(true);
              }}
              className="px-4 py-2 text-sm font-medium text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded-lg transition-colors"
            >
              完成 ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
