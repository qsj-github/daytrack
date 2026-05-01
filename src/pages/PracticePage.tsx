import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronLeft, Sparkles, Send, Loader2, BookOpen, FileText, Brain } from 'lucide-react';
import { usePracticeStore } from '../store/usePracticeStore';
import { PracticeCard } from '../components/PracticeCard';
import { PracticeResultPanel } from '../components/PracticeResultPanel';
import { AiSolverPanel } from '../components/AiSolverPanel';
import { AiSolverButton } from '../components/AiSolverButton';
import { getAvailableYears, getAvailableChapters, getAllSubjects } from '../data/questions';

export function PracticePage() {
  const navigate = useNavigate();
  const store = usePracticeStore();

  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [selectedChapter, setSelectedChapter] = useState('');
  const [selectedYear, setSelectedYear] = useState<number | ''>('');
  const [aiSolverVisible, setAiSolverVisible] = useState(false);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    const all = getAllSubjects();
    setSubjects(all);
    if (subject === '' && all.length > 0) setSubject(all[0].id);
  }, []);

  const chapters = getAvailableChapters(subject);
  const years = getAvailableYears();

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

  const isAnswered = store.currentQuestion ? !!store.results[store.currentQuestion.id] : false;
  const isCurrentCorrect = store.currentQuestion
    ? store.results[store.currentQuestion.id]?.isCorrect ?? false
    : false;

  // 首页：三模式入口
  if (!store.mode) {
    return (
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex items-center gap-4 pb-2">
          <div className="w-12 h-12 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-primary-200 dark:shadow-none">
            <Brain size={24} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-gray-100 tracking-tight">刷题中心</h1>
            <p className="text-sm text-gray-400 mt-0.5">章节练习 · 历年真题 · AI 模拟</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="group bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-lg hover:border-blue-200 dark:hover:border-blue-800 transition-all duration-300 overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-blue-400 to-blue-600" />
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-50 dark:bg-blue-900/20 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                  <BookOpen size={20} className="text-blue-500" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">章节练习</h3>
                  <p className="text-[11px] text-gray-400">按科目和章节刷题</p>
                </div>
              </div>
              <div className="space-y-2.5">
                <select
                  value={subject}
                  onChange={(e) => { setSubject(e.target.value); setSelectedChapter(''); }}
                  className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  {subjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={selectedChapter}
                  onChange={(e) => setSelectedChapter(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">选择章节</option>
                  {chapters.map(ch => (
                    <option key={ch} value={ch}>{ch}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => store.startChapterPractice(subject, selectedChapter)}
                disabled={!selectedChapter}
                className="w-full py-2.5 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:from-gray-300 disabled:to-gray-300 dark:disabled:from-gray-700 dark:disabled:to-gray-700 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
              >
                开始练习
              </button>
            </div>
          </div>

          <div className="group bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-lg hover:border-purple-200 dark:hover:border-purple-800 transition-all duration-300 overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-purple-400 to-purple-600" />
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-purple-50 dark:bg-purple-900/20 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                  <FileText size={20} className="text-purple-500" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">历年真题</h3>
                  <p className="text-[11px] text-gray-400">408 统考限时模拟</p>
                </div>
              </div>
              {years.length > 0 ? (
                <div className="space-y-2.5">
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    <option value="">选择年份</option>
                    {years.map(y => (
                      <option key={y} value={y}>{y} 年真题</option>
                    ))}
                  </select>
                  <button
                    onClick={() => selectedYear && store.startExamPractice(selectedYear)}
                    disabled={!selectedYear}
                    className="w-full py-2.5 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 disabled:from-gray-300 disabled:to-gray-300 dark:disabled:from-gray-700 dark:disabled:to-gray-700 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
                  >
                    开始真题
                  </button>
                </div>
              ) : (
                <div className="py-6 text-center">
                  <p className="text-xs text-gray-400">暂无真题数据，请先导入</p>
                </div>
              )}
            </div>
          </div>

          <div className="group bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm hover:shadow-lg hover:border-orange-200 dark:hover:border-orange-800 transition-all duration-300 overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-orange-400 to-orange-600" />
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-orange-50 dark:bg-orange-900/20 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Sparkles size={20} className="text-orange-500" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">AI 模拟出题</h3>
                  <p className="text-[11px] text-gray-400">AI 生成模拟试题</p>
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="flex-shrink-0 w-[120px] px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  >
                    {subjects.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleGenerate(); } }}
                    placeholder="输入知识点..."
                    className="flex-1 px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  />
                </div>
                <button
                  onClick={handleGenerate}
                  disabled={store.isGenerating || !query.trim()}
                  className="w-full py-2.5 bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 disabled:from-gray-300 disabled:to-gray-300 dark:disabled:from-gray-700 dark:disabled:to-gray-700 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
                >
                  {store.isGenerating ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      生成中...
                    </span>
                  ) : (
                    'AI 出题'
                  )}
                </button>
              </div>
              {store.generateError && !store.mode && (
                <p className="text-xs text-red-500">{store.generateError}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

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
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-8">
          <div className="flex flex-col items-center py-6">
            <div className="w-16 h-16 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg animate-bounce">
              <Loader2 size={28} className="text-white animate-spin" />
            </div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mt-4 mb-1">AI 正在生成练习题</h3>
            <p className="text-xs text-gray-400 mb-6">正在检索教材内容并生成题目，请稍候...</p>
          </div>
        </div>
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

  if (!store.isFinished && store.currentQuestion) {
    const q = store.currentQuestion;
    const total = store.questions.length;
    const current = store.currentIndex + 1;
    const modeLabel = store.mode === 'chapter' ? '章节练习' : store.mode === 'exam' ? '真题模拟' : 'AI 练习';

    return (
      <div className="max-w-3xl mx-auto p-8 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
              <ArrowLeft size={16} />
            </button>
            <span className="text-sm font-bold text-gray-500 dark:text-gray-400">{modeLabel}</span>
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

        {isAnswered && !isCurrentCorrect && !aiSolverVisible && (
          <AiSolverButton
            question={q}
            userAnswer={store.results[q.id]?.userAnswer || ''}
            isCorrect={false}
            onClick={() => setAiSolverVisible(true)}
          />
        )}

        {aiSolverVisible && (
          <AiSolverPanel
            question={q}
            userAnswer={store.results[q.id]?.userAnswer || ''}
            isCorrect={isCurrentCorrect}
            onClose={() => setAiSolverVisible(false)}
          />
        )}

        <div className="flex items-center justify-between">
          <button onClick={handlePrev} disabled={store.currentIndex === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-sm font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
            <ArrowLeft size={14} /> 上一题
          </button>
          {isAnswered && (
            store.currentIndex < total - 1 ? (
              <button onClick={() => { handleNext(); setAiSolverVisible(false); }}
                className="flex items-center gap-1.5 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all">
                下一题 <ArrowRight size={14} />
              </button>
            ) : (
              <button onClick={() => store.finishPractice()}
                className="flex items-center gap-1.5 px-6 py-2.5 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-xl transition-all">
                查看结果
              </button>
            )
          )}
        </div>
      </div>
    );
  }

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
