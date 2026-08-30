import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PracticeCard } from '@/components/PracticeCard';
import { getQuestionById, loadExamQuestionsById } from '@/data/questions';
import { EXAM_SUBJECTS } from '@/data/questions/subjectsConfig';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { inferQuality, type InferenceInput } from '@/utils/reviewInference';
import { renderMathHtml } from '@/utils/mathHtml';
import { parseOptionLabel } from '@/utils/optionText';
import type { AnswerBehaviorSignals, PracticeRecord } from '@/types';

/** 判断题目是否为选择题类型 */
function isChoiceQuestion(type?: string): boolean {
  return type === 'choice' || type === 'single-choice' || type === 'multi-choice' || type === 'judgment';
}

interface ReviewFocusViewProps {
  reviewQueue: PracticeRecord[];
  onBackToOverview: () => void;
  onBackToSearch: () => void;
}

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
  const [completed, setCompleted] = useState(false);
  const [completionStats, setCompletionStats] = useState({ total: 0, correct: 0, elapsed: 0 });
  const [loadingQuestion, setLoadingQuestion] = useState(false);

  const reviewStartTimeRef = useRef(Date.now());
  const containerRef = useRef<HTMLDivElement>(null);
  // 已尝试加载的试卷 —— 避免同一张试卷反复（重）加载导致无限请求循环
  const attemptedExamsRef = useRef<Set<string>>(new Set());

  const markAsReviewed = useWrongNoteStore((s) => s.markAsReviewed);
  const recordExplanationViewed = useWrongNoteStore((s) => s.recordExplanationViewed);
  const processCorrectAnswer = useWrongNoteStore((s) => s.processCorrectAnswer);
  const plans = useWrongNoteStore((s) => s.plans);

  const currentRecord = reviewQueue[currentIndex];
  const question = currentRecord ? getQuestionById(currentRecord.questionId) : undefined;
  const isCurrentChoice = question ? isChoiceQuestion(question.type) : false;
  const isAnswered = currentRecord ? answeredIds.has(currentRecord.id) : false;
  const isRevealed = currentRecord ? revealedIds.has(currentRecord.id) : false;

  // 查找下一个有效题目的索引（题目数据已加载）
  const findNextValidIndex = React.useCallback((fromIndex: number): number | null => {
    for (let i = fromIndex + 1; i < reviewQueue.length; i++) {
      const rec = reviewQueue[i];
      if (rec && getQuestionById(rec.questionId)) return i;
    }
    for (let i = fromIndex - 1; i >= 0; i--) {
      const rec = reviewQueue[i];
      if (rec && getQuestionById(rec.questionId)) return i;
    }
    return null;
  }, [reviewQueue]);

  // 按科目分组
  const subjectGroups = React.useMemo(() => {
    const groups: { key: string; label: string; items: { record: PracticeRecord; globalIndex: number }[] }[] = [];
    const map = new Map<string, { label: string; items: { record: PracticeRecord; globalIndex: number }[] }>();
    for (let i = 0; i < reviewQueue.length; i++) {
      const r = reviewQueue[i];
      if (!r) continue;
      const key = r.subject || '未知';
      let group = map.get(key);
      if (!group) {
        group = { label: SUBJECT_SHORT[key] || key.slice(0, 4), items: [] };
        map.set(key, group);
      }
      group.items.push({ record: r, globalIndex: i });
    }
    for (const [key, val] of map) {
      groups.push({ key, ...val });
    }
    return groups;
  }, [reviewQueue]);

  // 当前记录不存在时（如队列收缩导致越界），自动跳转到有效题目
  useEffect(() => {
    if (completed) return;
    if (!currentRecord) {
      const nextIdx = findNextValidIndex(currentIndex);
      if (nextIdx !== null) setCurrentIndex(nextIdx);
    }
  }, [currentRecord, currentIndex, reviewQueue, completed, findNextValidIndex]);

  // 当题目数据未加载时（如懒加载的真题），异步加载对应试卷。
  // loadingQuestion 仅在找到 examEntry 时设为 true，非真题题目不会触发异步加载。
  useEffect(() => {
    if (completed || !currentRecord || question || loadingQuestion) return;

    const examEntry = EXAM_SUBJECTS.find(e =>
      currentRecord.questionId.includes(e.name)
    );
    if (!examEntry) return;
    if (attemptedExamsRef.current.has(examEntry.id)) return;
    attemptedExamsRef.current.add(examEntry.id);

    let cancelled = false;
    setLoadingQuestion(true);
    loadExamQuestionsById(examEntry.id).then(() => {
      if (cancelled) return;
      setLoadingQuestion(false);
      const loaded = getQuestionById(currentRecord.questionId);
      if (!loaded) {
        const nextIdx = findNextValidIndex(currentIndex);
        if (nextIdx !== null) setCurrentIndex(nextIdx);
      }
    }).catch(() => {
      if (!cancelled) setLoadingQuestion(false);
    });

    return () => { cancelled = true; };
  }, [currentRecord, currentRecord?.questionId, question, completed, currentIndex, findNextValidIndex, loadingQuestion]);

  // 自动滚动当前题号到可见区域
  useEffect(() => {
    const el = document.getElementById(`review-nav-${currentIndex}`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentIndex]);

  // 记录每题开始时间
  useEffect(() => {
    if (currentRecord && !answerStartTimes[currentRecord.id]) {
      setAnswerStartTimes((prev) => ({ ...prev, [currentRecord.id]: Date.now() }));
    }
  }, [currentRecord, answerStartTimes]);

  // 非选择题显示答案
  const handleReveal = useCallback(() => {
    if (!currentRecord) return;
    setRevealedIds((prev) => new Set(prev).add(currentRecord.id));

    const quality = inferQuality('essay', {
      isCorrect: false,
      elapsedMs: Date.now() - (answerStartTimes[currentRecord.id] || Date.now()),
      viewedExplanation: true,
    });
    markAsReviewed(currentRecord.id, quality);
  }, [currentRecord, answerStartTimes, markAsReviewed]);

  // 键盘快捷键
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (completed) return;
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (currentIndex < reviewQueue.length - 1) {
          setCurrentIndex((i) => i + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIndex > 0) {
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
  }, [currentIndex, reviewQueue.length, completed, isCurrentChoice, currentRecord, revealedIds, handleReveal]);

  // 触摸手势
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = Math.abs(touch.clientY - touchStartRef.current.y);
    touchStartRef.current = null;

    if (deltaY > 50) return;
    if (Math.abs(deltaX) < 50) return;

    if (deltaX < 0 && currentIndex < reviewQueue.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else if (deltaX > 0 && currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
    }
  };

  // 选择题答题
  const handleAnswer = (questionId: string, answer: string, _signals?: AnswerBehaviorSignals) => {
    if (!currentRecord) return;
    setUserAnswers((prev) => ({ ...prev, [currentRecord.id]: answer }));
    setAnsweredIds((prev) => new Set(prev).add(currentRecord.id));

    const elapsedMs = Date.now() - (answerStartTimes[currentRecord.id] || Date.now());
    const q = getQuestionById(questionId);
    if (q) {
      const isCorrect = answer === currentRecord.correctAnswer;
      const input: InferenceInput = {
        isCorrect,
        elapsedMs,
        viewedExplanation: false,
      };
      const quality = inferQuality(q.type, input);
      void markAsReviewed(currentRecord.id, quality).then(() => {
        if (!isCorrect) return;
        const relatedPlans = plans.filter((p) => p.recordIds.includes(currentRecord.id));
        for (const plan of relatedPlans) {
          void processCorrectAnswer(plan.subject, plan.knowledgePoint, plan.errorCategory);
        }
      });
    }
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
  };

  const handleExpandExplanation = () => {
    if (!currentRecord) return;
    setExpandedExplanations((prev) => new Set(prev).add(currentRecord.id));
    void recordExplanationViewed(currentRecord.id);
  };

  const goToQuestion = (index: number) => {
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
    if (loadingQuestion) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-6">
          <div className="text-gray-500 dark:text-gray-400 text-center">
            <div className="text-4xl mb-2">⏳</div>
            <p>正在加载题目数据...</p>
          </div>
        </div>
      );
    }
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
      className="h-full overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="h-full grid overflow-hidden" style={{ gridTemplateColumns: '220px 1fr' }}>
        {/* 左侧栏 — 题号导航 */}
        <div
          className="border-r overflow-y-auto p-4"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={onBackToOverview}
              className="text-xs px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              style={{ color: 'var(--color-steel)' }}
            >
              ← 概览
            </button>
            <button
              onClick={onBackToSearch}
              className="text-xs px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              style={{ color: 'var(--color-steel)' }}
            >
              管理
            </button>
          </div>

          <h3 className="text-caption-bold mb-3" style={{ color: 'var(--color-ink)' }}>
            题号导航
            <span className="ml-2 text-xs font-normal" style={{ color: 'var(--color-steel)' }}>
              {answeredIds.size + revealedIds.size}/{reviewQueue.length}
            </span>
          </h3>

          {subjectGroups.map((group) => (
            <div key={group.key} className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium" style={{ color: 'var(--color-ink)' }}>
                  {group.label}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--color-steel)' }}>
                  {group.items.filter(({ record }) => answeredIds.has(record.id) || revealedIds.has(record.id)).length}/{group.items.length}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {group.items.map(({ record, globalIndex }) => {
                  const isDone = answeredIds.has(record.id) || revealedIds.has(record.id);
                  const isCurrent = globalIndex === currentIndex;

                  let bg = 'var(--color-surface)';
                  let fg = 'var(--color-ink)';
                  if (isCurrent) {
                    bg = 'var(--color-primary)';
                    fg = '#fff';
                  } else if (isDone) {
                    bg = 'var(--card-tint-mint)';
                    fg = 'var(--color-success)';
                  }

                  return (
                    <button
                      id={`review-nav-${globalIndex}`}
                      key={record.id}
                      onClick={() => goToQuestion(globalIndex)}
                      className="w-full h-9 rounded flex items-center justify-center text-caption-bold transition-all"
                      style={{ backgroundColor: bg, color: fg }}
                    >
                      {(globalIndex + 1).toString().padStart(2, '0')}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* 图例 */}
          <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
            <div className="flex items-center gap-3 text-[10px]" style={{ color: 'var(--color-steel)' }}>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: 'var(--color-primary)' }} />
                当前
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: 'var(--card-tint-mint)' }} />
                已答
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: 'var(--color-surface)' }} />
                未答
              </div>
            </div>
          </div>
        </div>

        {/* 右侧：题目内容 + 底部导航 */}
        <div className="flex flex-col overflow-hidden">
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
                          {question.options.map((opt, idx) => {
                            const { letter, text: optionText } = parseOptionLabel(opt);
                            return (
                              <div
                                key={idx}
                                className="p-3 rounded-lg bg-gray-50 dark:bg-gray-800 text-sm text-gray-700 dark:text-gray-300"
                              >
                                <span className="font-medium mr-2">{letter}.</span>
                                <span dangerouslySetInnerHTML={{ __html: renderMathHtml(optionText) }} />
                              </div>
                            );
                          })}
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
          <div className="flex-shrink-0 px-4 py-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
            <div className="flex items-center justify-between">
              <button
                onClick={() => goToQuestion(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}
                className="px-4 py-2 text-sm font-medium disabled:opacity-30 rounded-lg transition-colors"
                style={{ color: 'var(--color-ink)' }}
              >
                ← 上一题
              </button>
              <span className="text-xs" style={{ color: 'var(--color-steel)' }}>
                {currentIndex + 1} / {reviewQueue.length}
                <span className="ml-2 hidden sm:inline">← → 切题 · Space 显示答案</span>
              </span>
              {currentIndex < reviewQueue.length - 1 ? (
                <button
                  onClick={() => goToQuestion(currentIndex + 1)}
                  className="px-4 py-2 text-sm font-medium rounded-lg transition-colors"
                  style={{ color: 'var(--color-primary)' }}
                >
                  下一题 →
                </button>
              ) : (
                <button
                  onClick={() => {
                    // 自动把未答的非选择题标记为跳过
                    reviewQueue.forEach((r) => {
                      if (answeredIds.has(r.id) || revealedIds.has(r.id)) return;
                      const q = getQuestionById(r.questionId);
                      if (!q || isChoiceQuestion(q.type)) return;
                      setAnsweredIds((prev) => new Set(prev).add(r.id));
                      const quality = inferQuality('essay', {
                        isCorrect: false,
                        elapsedMs: Date.now() - (answerStartTimes[r.id] || Date.now()),
                        viewedExplanation: false,
                      });
                      void markAsReviewed(r.id, quality);
                    });

                    const correctCount = reviewQueue.filter(
                      (r) => answeredIds.has(r.id) && userAnswers[r.id] === r.correctAnswer
                    ).length;
                    setCompletionStats({
                      total: reviewQueue.length,
                      correct: correctCount,
                      elapsed: Date.now() - reviewStartTimeRef.current,
                    });
                    setCompleted(true);
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-lg transition-colors"
                  style={{ color: 'var(--color-success)' }}
                >
                  完成 ✓
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
