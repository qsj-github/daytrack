/**
 * AiQuestionGenPage — AI 智能出题页面
 * 选择知识点/科目 → AI 生成题目 → 练习 → 保存到个人题库
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles, Loader2, ChevronDown, CheckCircle, XCircle,
  BookOpen, RotateCcw, Save, ArrowRight, Zap,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { PracticeCard } from '@/components/PracticeCard';
import { TEXTBOOK_SUBJECTS } from '@/data/questions/subjectsConfig';
import { generateQuestions, type GeneratedQuestion, type QuestionGenConfig } from '@/services/aiQuestionGenService';

const MODES = [
  { id: 'knowledge', label: '知识点巩固', desc: '针对特定知识点生成练习题', icon: BookOpen },
  { id: 'weakness', label: '薄弱强化', desc: '根据错题记录生成强化题', icon: Zap },
  { id: 'exam', label: '模拟真题', desc: '模拟考研真题风格出题', icon: Sparkles },
];

export const AiQuestionGenPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const { settings } = useSettingsStore();

  const [mode, setMode] = useState<string>('knowledge');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [knowledgePoint, setKnowledgePoint] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [count, setCount] = useState(5);
  const [generated, setGenerated] = useState<GeneratedQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [showResults, setShowResults] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const canGenerate = settings?.aiApiKey && (mode !== 'knowledge' || knowledgePoint.trim());

  const handleGenerate = useCallback(async () => {
    if (!settings?.aiApiKey || !canGenerate) return;
    setIsGenerating(true);
    setGenError('');
    setGenerated([]);
    setCurrentIndex(0);
    setUserAnswers({});
    setShowResults(false);
    try {
      const config: QuestionGenConfig = {
        subject: selectedSubject,
        difficulty,
        type: 'choice',
        count,
        focusPoints: mode === 'knowledge' && knowledgePoint.trim() ? [knowledgePoint] : undefined,
      };
      const result = await generateQuestions(config, settings);
      setGenerated(result);
    } catch (err: unknown) {
      setGenError(err instanceof Error ? err.message : '生成失败，请检查 AI 配置');
    } finally {
      setIsGenerating(false);
    }
  }, [settings, canGenerate, selectedSubject, knowledgePoint, difficulty, count, mode]);

  const handleAnswer = useCallback((questionId: string, answer: string) => {
    setUserAnswers((prev) => ({ ...prev, [currentIndex]: answer }));
  }, [currentIndex]);

  const handleNext = useCallback(() => {
    if (currentIndex < generated.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setShowResults(true);
    }
  }, [currentIndex, generated.length]);

  const handleRegenerate = useCallback(async () => {
    if (!settings?.aiApiKey) return;
    setIsGenerating(true);
    try {
      const config: QuestionGenConfig = {
        subject: selectedSubject,
        difficulty,
        type: 'choice',
        count: 1,
        focusPoints: mode === 'knowledge' && knowledgePoint.trim() ? [knowledgePoint] : undefined,
      };
      const result = await generateQuestions(config, settings);
      if (result.length > 0) {
        setGenerated((prev) => {
          const next = [...prev];
          next[currentIndex] = result[0];
          return next;
        });
        setUserAnswers((prev) => {
          const next = { ...prev };
          delete next[currentIndex];
          return next;
        });
      }
    } catch (err) {
      console.error('[AiQuestionGenPage] 重新生成失败:', err);
    } finally {
      setIsGenerating(false);
    }
  }, [settings, selectedSubject, difficulty, mode, knowledgePoint, currentIndex]);

  const correctCount = generated.filter((q, i) => userAnswers[i] === q.answer).length;

  // 未登录
  if (!currentUser) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Sparkles size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="text-gray-500 mb-4">请先登录使用 AI 出题</p>
          <button onClick={() => navigate('/login')} className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm font-bold">
            去登录
          </button>
        </div>
      </div>
    );
  }

  // 无 AI 配置
  if (!settings?.aiApiKey) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Sparkles size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="text-gray-500 mb-2">未配置 AI 服务</p>
          <p className="text-xs text-gray-400 mb-4">请先在设置中配置 AI API Key</p>
          <button onClick={() => navigate('/settings')} className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm font-bold">
            去设置
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* 页面头部 */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 text-white">
          <Sparkles size={20} />
        </div>
        <div>
          <h1 className="text-xl font-black" style={{ color: 'var(--color-ink, #111)' }}>AI 智能出题</h1>
          <p className="text-xs text-gray-400">基于知识点或薄弱点，AI 生成个性化练习题</p>
        </div>
      </div>

      {/* 配置面板 */}
      {generated.length === 0 && !isGenerating && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
          {/* 模式选择 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">出题模式</label>
            <div className="grid grid-cols-3 gap-3">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    'p-4 rounded-xl border-2 text-left transition-all',
                    mode === m.id
                      ? 'border-primary-400 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200'
                  )}
                >
                  <m.icon size={18} className={mode === m.id ? 'text-primary-500' : 'text-gray-400'} />
                  <div className="text-sm font-bold mt-2" style={{ color: 'var(--color-ink, #111)' }}>{m.label}</div>
                  <div className="text-[10px] text-gray-400 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 科目选择 */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">科目</label>
            <div className="flex flex-wrap gap-2">
              {TEXTBOOK_SUBJECTS.map((s: { id: string; name: string }) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedSubject(s.id === selectedSubject ? '' : s.id)}
                  className={cn(
                    'px-4 py-2 rounded-lg text-xs font-medium border transition-all',
                    selectedSubject === s.id
                      ? 'border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-900/20'
                      : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-300'
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          {/* 知识点输入（仅 knowledge 模式） */}
          {mode === 'knowledge' && (
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">知识点</label>
              <input
                type="text"
                value={knowledgePoint}
                onChange={(e) => setKnowledgePoint(e.target.value)}
                placeholder="例：二叉树的遍历、TCP 三次握手、快速排序..."
                className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                style={{
                  backgroundColor: 'var(--color-canvas, #fafafa)',
                  border: '1px solid var(--color-hairline, #e5e7eb)',
                  color: 'var(--color-ink, #111)',
                }}
              />
            </div>
          )}

          {/* 难度 + 数量 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">难度</label>
              <div className="flex gap-2">
                {(['easy', 'medium', 'hard'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={cn(
                      'flex-1 py-2 rounded-lg text-xs font-medium border transition-all',
                      difficulty === d
                        ? d === 'easy' ? 'border-green-400 bg-green-50 text-green-700 dark:bg-green-900/20'
                        : d === 'medium' ? 'border-yellow-400 bg-yellow-50 text-yellow-700 dark:bg-yellow-900/20'
                        : 'border-red-400 bg-red-50 text-red-700 dark:bg-red-900/20'
                        : 'border-gray-200 dark:border-gray-700 text-gray-500'
                    )}
                  >
                    {d === 'easy' ? '简单' : d === 'medium' ? '中等' : '困难'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 block">题数</label>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                style={{
                  backgroundColor: 'var(--color-canvas, #fafafa)',
                  border: '1px solid var(--color-hairline, #e5e7eb)',
                  color: 'var(--color-ink, #111)',
                }}
              >
                {[3, 5, 8, 10].map((n) => (
                  <option key={n} value={n}>{n} 题</option>
                ))}
              </select>
            </div>
          </div>

          {/* 生成按钮 */}
          <button
            onClick={handleGenerate}
            disabled={!canGenerate}
            className="w-full py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-xl text-sm font-bold hover:from-purple-600 hover:to-pink-600 disabled:opacity-40 transition-all flex items-center justify-center gap-2"
          >
            <Sparkles size={16} />
            开始生成
          </button>

          {genError && (
            <p className="text-xs text-red-500 text-center">{genError}</p>
          )}
        </div>
      )}

      {/* 生成中 */}
      {isGenerating && (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 size={32} className="animate-spin text-purple-500 mb-4" />
          <p className="text-sm text-gray-500">AI 正在出题，请稍候...</p>
        </div>
      )}

      {/* 做题区 */}
      {generated.length > 0 && !showResults && (
        <div className="space-y-4">
          {/* 进度条 */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-500"
                style={{ width: `${((currentIndex + 1) / generated.length) * 100}%` }}
              />
            </div>
            <span className="text-xs text-gray-400 font-medium">{currentIndex + 1}/{generated.length}</span>
          </div>

          {/* 当前题目 */}
          <PracticeCard
            question={{
              id: `ai-${currentIndex}`,
              type: 'choice' as const,
              question: generated[currentIndex].question,
              options: generated[currentIndex].options,
              answer: generated[currentIndex].answer,
              explanation: generated[currentIndex].explanation,
              difficulty: generated[currentIndex].difficulty,
              subject: selectedSubject || 'ai-generated',
              chapter: knowledgePoint || 'AI 出题',
              year: 0,
              source: 'ai',
            }}
            userAnswer={userAnswers[currentIndex] || ''}
            isAnswered={!!userAnswers[currentIndex]}
            onAnswer={handleAnswer}
          />

          {/* 操作按钮 */}
          <div className="flex items-center justify-between">
            <button
              onClick={handleRegenerate}
              disabled={isGenerating}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-gray-500 hover:text-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              <RotateCcw size={12} /> 重新生成此题
            </button>
            <button
              onClick={handleNext}
              disabled={!userAnswers[currentIndex]}
              className="flex items-center gap-1.5 px-6 py-2.5 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 disabled:opacity-40 transition-colors"
            >
              {currentIndex < generated.length - 1 ? (
                <>下一题 <ArrowRight size={14} /></>
              ) : (
                '查看结果'
              )}
            </button>
          </div>
        </div>
      )}

      {/* 结果页 */}
      {showResults && generated.length > 0 && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 space-y-5">
          <div className="text-center">
            <div className="text-5xl font-black mb-2" style={{ color: 'var(--color-ink, #111)' }}>
              {correctCount}/{generated.length}
            </div>
            <p className="text-sm text-gray-500">
              {correctCount === generated.length
                ? '🎉 全部正确！掌握得非常好！'
                : correctCount >= generated.length * 0.7
                ? '👍 不错！继续巩固薄弱点'
                : '💪 需要加强练习，再试一次吧'}
            </p>
          </div>

          {/* 答题详情 */}
          <div className="space-y-3">
            {generated.map((q, i) => {
              const isCorrect = userAnswers[i] === q.answer;
              return (
                <div
                  key={i}
                  className={cn(
                    'p-4 rounded-xl border',
                    isCorrect
                      ? 'border-green-200 bg-green-50/50 dark:border-green-800 dark:bg-green-900/10'
                      : 'border-red-200 bg-red-50/50 dark:border-red-800 dark:bg-red-900/10'
                  )}
                >
                  <div className="flex items-start gap-2">
                    {isCorrect ? (
                      <CheckCircle size={16} className="text-green-500 mt-0.5 shrink-0" />
                    ) : (
                      <XCircle size={16} className="text-red-500 mt-0.5 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium line-clamp-2" style={{ color: 'var(--color-ink, #111)' }}>
                        {i + 1}. {q.question}
                      </p>
                      <div className="mt-1.5 text-xs text-gray-500">
                        <span>你的答案：{userAnswers[i] || '未作答'}</span>
                        <span className="mx-2">·</span>
                        <span>正确答案：{q.answer}</span>
                      </div>
                      {!isCorrect && q.explanation && (
                        <p className="mt-2 text-xs text-gray-500 bg-white dark:bg-gray-800 p-2 rounded-md">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 操作按钮 */}
          <div className="flex gap-3">
            <button
              onClick={() => {
                setGenerated([]);
                setShowResults(false);
                setUserAnswers({});
              }}
              className="flex-1 py-2.5 text-sm font-medium border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              style={{ color: 'var(--color-ink, #111)' }}
            >
              重新出题
            </button>
            <button
              onClick={() => navigate('/practice')}
              className="flex-1 py-2.5 text-sm font-bold bg-primary-500 text-white rounded-xl hover:bg-primary-600 transition-colors"
            >
              进入刷题
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
