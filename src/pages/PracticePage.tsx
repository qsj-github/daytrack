import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronLeft, Sparkles, Send, Loader2 } from 'lucide-react';
import { usePracticeStore } from '../store/usePracticeStore';
import { PracticeCard } from '../components/PracticeCard';
import { PracticeResultPanel } from '../components/PracticeResultPanel';
import { SUBJECTS } from '../data/knowledgeBase';

export function PracticePage() {
  const navigate = useNavigate();
  const store = usePracticeStore();

  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('data-structure');

  const handleGenerate = () => {
    if (!query.trim()) return;
    store.generateAIQuestions(query.trim(), subject);
  };

  const handleSubmitAnswer = async (questionId: string, answer: string) => {
    await store.submitAnswer(questionId, answer);
  };

  const handleNext = () => store.nextQuestion();
  const handlePrev = () => store.prevQuestion();
  const handleRetry = () => store.reset();

  // 首页：输入问题生成题目
  if (!store.mode) {
    return (
      <div className="max-w-3xl mx-auto p-8 space-y-6">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={() => navigate(-1)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
            <ChevronLeft size={20} />
          </button>
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">AI 智能刷题</h2>
            <p className="text-xs text-gray-400 mt-0.5">基于教材内容 AI 自动生成练习题</p>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-red-500 rounded-xl flex items-center justify-center shadow-lg">
              <Sparkles size={22} className="text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">AI 智能练习</h3>
              <p className="text-xs text-gray-400">输入你想练习的知识点，AI 自动生成题目</p>
            </div>
          </div>

          <div className="flex gap-2">
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              {SUBJECTS.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleGenerate(); } }}
              placeholder="例如：二叉树的遍历、信号量机制..."
              className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={handleGenerate}
              disabled={store.isGenerating || !query.trim()}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed"
            >
              {store.isGenerating ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Send size={16} />
              )}
              {store.isGenerating ? '生成中...' : '出题'}
            </button>
          </div>

          {store.generateError && (
            <p className="text-xs text-red-500">{store.generateError}</p>
          )}
        </div>
      </div>
    );
  }

  // 加载骨架屏：AI 正在生成题目
  if (store.isGenerating) {
    return (
      <div className="max-w-3xl mx-auto p-8 space-y-4">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={() => store.reset()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">AI 智能刷题</h2>
            <p className="text-xs text-gray-400 mt-0.5">正在生成题目...</p>
          </div>
        </div>

        {/* 进度示意图 */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-8">
          <div className="flex flex-col items-center py-6">
            <div className="relative mb-6">
              <div className="w-16 h-16 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg animate-bounce">
                <Loader2 size={28} className="text-white animate-spin" />
              </div>
            </div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-1">AI 正在生成练习题</h3>
            <p className="text-xs text-gray-400 mb-6">正在检索教材内容并生成题目，请稍候...</p>

            <div className="w-full max-w-md space-y-3">
              {[
                { label: '检索相关教材内容', done: true },
                { label: '分析知识点', done: true },
                { label: '生成练习题', done: false },
              ].map((step, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center ${
                    step.done ? 'bg-green-100 dark:bg-green-900/20' : 'bg-gray-100 dark:bg-gray-800'
                  }`}>
                    {step.done ? (
                      <div className="w-2.5 h-2.5 bg-green-500 rounded-full" />
                    ) : (
                      <Loader2 size={12} className="text-primary-500 animate-spin" />
                    )}
                  </div>
                  <span className={`text-sm ${step.done ? 'text-gray-500' : 'text-primary-600 font-bold'}`}>
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 骨架题卡占位 */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6 animate-pulse space-y-4">
          <div className="flex gap-2">
            <div className="h-5 w-12 bg-gray-200 dark:bg-gray-700 rounded-full" />
            <div className="h-5 w-32 bg-gray-200 dark:bg-gray-700 rounded-full" />
          </div>
          <div className="space-y-2">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
          </div>
          <div className="space-y-2 pt-2">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-12 bg-gray-100 dark:bg-gray-800 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 答题过程
  if (!store.isFinished && store.currentQuestion) {
    const q = store.currentQuestion;
    const isAnswered = !!store.results[q.id];
    const total = store.questions.length;
    const current = store.currentIndex + 1;

    return (
      <div className="max-w-3xl mx-auto p-8 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
              <ArrowLeft size={16} />
            </button>
            <span className="text-sm font-bold text-gray-500 dark:text-gray-400">AI 智能练习</span>
          </div>
          <span className="text-xs text-gray-400">{current}/{total}</span>
        </div>

        <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5">
          <div className="h-1.5 rounded-full bg-primary-500 transition-all" style={{ width: `${(current / total) * 100}%` }} />
        </div>

        <PracticeCard
          question={q}
          onAnswer={handleSubmitAnswer}
          isAnswered={isAnswered}
          userAnswer={store.results[q.id]?.userAnswer}
        />

        <div className="flex items-center justify-between">
          <button
            onClick={handlePrev}
            disabled={store.currentIndex === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-sm font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            <ArrowLeft size={14} />
            上一题
          </button>

          {isAnswered && (
            store.currentIndex < total - 1 ? (
              <button onClick={handleNext} className="flex items-center gap-1.5 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all">
                下一题
                <ArrowRight size={14} />
              </button>
            ) : (
              <button onClick={() => store.finishPractice()} className="flex items-center gap-1.5 px-6 py-2.5 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-xl transition-all">
                查看结果
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  // 结果页
  const total = store.questions.length;
  const correct = Object.values(store.results).filter(r => r.isCorrect).length;

  return (
    <div className="max-w-3xl mx-auto p-8">
      <PracticeResultPanel
        total={total}
        correct={correct}
        results={store.results}
        onRetry={handleRetry}
        onBack={() => store.reset()}
      />
    </div>
  );
}
