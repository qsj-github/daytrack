import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, FileText, Brain, TrendingUp, AlertTriangle } from 'lucide-react';
import { usePracticeStore } from '../store/usePracticeStore';
import { useWeaknessStore } from '../store/useWeaknessStore';
import { PracticeCard } from '../components/PracticeCard';
import { PracticeResultPanel } from '../components/PracticeResultPanel';
import { getAvailableYears, getAvailableChapters, getAllSubjects } from '../data/questions';

export function PracticePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const store = usePracticeStore();

  const [subject, setSubject] = useState('');
  const [selectedChapter, setSelectedChapter] = useState('');
  const [selectedYear, setSelectedYear] = useState<number | ''>('');
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    const all = getAllSubjects();
    setSubjects(all);

    const urlSubject = searchParams.get('subject');
    const urlChapter = searchParams.get('chapter');

    if (urlSubject && urlChapter && all.length > 0) {
      setSubject(urlSubject);
      setSelectedChapter(urlChapter);
      store.startChapterPractice(urlSubject, urlChapter);
      setSearchParams({});
      return;
    }

    if (subject === '' && all.length > 0) setSubject(all[0].id);
  }, []);

  const chapters = getAvailableChapters(subject);
  const years = getAvailableYears();

  const handleSubmitAnswer = async (questionId: string, answer: string) => {
    await store.submitAnswer(questionId, answer);
  };

  const handleNext = () => store.nextQuestion();
  const handlePrev = () => store.prevQuestion();
  const handleRetry = () => store.reset();

  const isAnswered = store.currentQuestion ? !!store.results[store.currentQuestion.id] : false;

  if (!store.mode) {
    return (
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex items-center gap-4 pb-2">
          <div className="w-12 h-12 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-primary-200 dark:shadow-none">
            <Brain size={24} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-gray-100 tracking-tight">刷题中心</h1>
            <p className="text-sm text-gray-400 mt-0.5">章节练习 · 历年真题</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
        </div>
      </div>
    );
  }

  if (!store.isFinished && store.currentQuestion) {
    const q = store.currentQuestion;
    const total = store.questions.length;
    const current = store.currentIndex + 1;
    const modeLabel = store.mode === 'chapter' ? '章节练习' : '真题模拟';
    const adaptiveDifficulty = useWeaknessStore.getState().getAdaptiveDifficulty();
    const diffIcon = adaptiveDifficulty === 'easy' ? '🟢' : adaptiveDifficulty === 'medium' ? '🟡' : '🔴';
    const diffLabel = adaptiveDifficulty === 'easy' ? '简单' : adaptiveDifficulty === 'medium' ? '中等' : '困难';
    const dueReviews = useWeaknessStore.getState().getDueReviews();

    return (
      <div className="max-w-3xl mx-auto p-8 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
              <ArrowLeft size={16} />
            </button>
            <span className="text-sm font-bold text-gray-500 dark:text-gray-400">{modeLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            {/* 动态难度指示器 */}
            <div className="flex items-center gap-1 px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded-lg" title="根据你的答题情况动态调整">
              <TrendingUp size={12} className="text-gray-400" />
              <span className="text-xs font-bold text-gray-500">{diffIcon} {diffLabel}</span>
            </div>
            {/* 待复习提醒 */}
            {dueReviews.length > 0 && (
              <button
                onClick={() => navigate('/weakness')}
                className="flex items-center gap-1 px-2 py-1 bg-amber-50 dark:bg-amber-900/20 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-all"
                title="有待复习的弱项"
              >
                <AlertTriangle size={12} className="text-amber-500" />
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400">{dueReviews.length}</span>
              </button>
            )}
            <span className="text-xs text-gray-400">{current}/{total}</span>
          </div>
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
          <button onClick={handlePrev} disabled={store.currentIndex === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-sm font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
            <ArrowLeft size={14} /> 上一题
          </button>
          {isAnswered && (
            store.currentIndex < total - 1 ? (
              <button onClick={handleNext}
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
