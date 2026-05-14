import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, FileText, Brain, TrendingUp, AlertTriangle, RotateCcw, BarChart3 } from 'lucide-react';
import { usePracticeStore } from '../store/usePracticeStore';
import { useWeaknessStore } from '../store/useWeaknessStore';
import { PracticeCard } from '../components/PracticeCard';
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
      <div className="max-w-2xl mx-auto p-6 space-y-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--color-primary)' }}>
            <Brain size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-h3" style={{ color: 'var(--color-ink)' }}>刷题中心</h1>
            <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>章节练习 · 历年真题 · 错题基因分析</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card-feature" style={{ padding: '20px' }}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}>
                <BookOpen size={18} />
              </div>
              <div>
                <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>章节练习</h3>
                <p className="text-caption" style={{ color: 'var(--color-steel)' }}>按科目和章节刷题</p>
              </div>
            </div>
            <div className="space-y-3">
              <select
                value={subject}
                onChange={(e) => { setSubject(e.target.value); setSelectedChapter(''); }}
                className="input-field w-full h-auto !py-2 !px-3 text-body-sm"
              >
                {subjects.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={selectedChapter}
                onChange={(e) => setSelectedChapter(e.target.value)}
                className="input-field w-full h-auto !py-2 !px-3 text-body-sm"
              >
                <option value="">选择章节</option>
                {chapters.map(ch => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </select>
              <button
                onClick={() => store.startChapterPractice(subject, selectedChapter)}
                disabled={!selectedChapter}
                className="btn-primary w-full !justify-center"
              >
                开始练习
              </button>
            </div>
          </div>

          <div className="card-feature" style={{ padding: '20px' }}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
                <FileText size={18} />
              </div>
              <div>
                <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>历年真题</h3>
                <p className="text-caption" style={{ color: 'var(--color-steel)' }}>408 统考限时模拟</p>
              </div>
            </div>
            {years.length > 0 ? (
              <div className="space-y-3">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value ? Number(e.target.value) : '')}
                  className="input-field w-full h-auto !py-2 !px-3 text-body-sm"
                >
                  <option value="">选择年份</option>
                  {years.map(y => (
                    <option key={y} value={y}>{y} 年真题</option>
                  ))}
                </select>
                <button
                  onClick={() => selectedYear && store.startExamPractice(selectedYear)}
                  disabled={!selectedYear}
                  className="btn-primary w-full !justify-center"
                >
                  开始真题
                </button>
              </div>
            ) : (
              <div className="py-8 text-center">
                <p className="text-caption" style={{ color: 'var(--color-steel)' }}>暂无真题数据，请先导入</p>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/wrong-note-summary')}
            className="card-base flex items-center gap-3 cursor-pointer"
            style={{ padding: '16px 20px' }}
          >
            <div className="w-9 h-9 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}>
              <AlertTriangle size={16} />
            </div>
            <div className="text-left">
              <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>错题基因分析</p>
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>AI 诊断知识漏洞</p>
            </div>
          </button>

          <button
            onClick={() => navigate('/weakness')}
            className="card-base flex items-center gap-3 cursor-pointer"
            style={{ padding: '16px 20px' }}
          >
            <div className="w-9 h-9 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }}>
              <TrendingUp size={16} />
            </div>
            <div className="text-left">
              <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>补弱计划</p>
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>漏洞修复闭环追踪</p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (store.isFinished && store.currentQuestion) {
    const modeLabel = store.mode === 'chapter' ? '章节练习' : '真题模拟';

    return (
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => store.reset()} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
            <ArrowLeft size={16} />
          </button>
          <span className="text-body-sm-medium" style={{ color: 'var(--color-steel)' }}>{modeLabel}</span>
        </div>

        <div className="card-feature text-center">
          <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4" style={{ backgroundColor: 'var(--color-primary)' }}>
            <BarChart3 size={28} className="text-white" />
          </div>

          <h2 className="text-h4 mb-2" style={{ color: 'var(--color-ink)' }}>练习完成！</h2>
          <p className="text-body-sm mb-6" style={{ color: 'var(--color-steel)' }}>以下是你的答题统计</p>

          <div className="flex items-center justify-center gap-8 mb-6">
            <div className="text-center">
              <p className="text-h3" style={{ color: 'var(--color-ink)' }}>{store.results ? Object.keys(store.results).length : 0}</p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>总题数</p>
            </div>
            <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
            <div className="text-center">
              <p className="text-h3" style={{ color: 'var(--color-success)' }}>
                {store.results ? Object.values(store.results).filter((r: { isCorrect: boolean }) => r.isCorrect).length : 0}
              </p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>正确</p>
            </div>
            <div className="w-px h-10" style={{ backgroundColor: 'var(--color-hairline)' }} />
            <div className="text-center">
              <p className="text-h3" style={{ color: 'var(--color-error)' }}>
                {store.results ? Object.values(store.results).filter((r: { isCorrect: boolean }) => !r.isCorrect).length : 0}
              </p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>错误</p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-3">
            <button onClick={handleRetry} className="btn-secondary">
              <RotateCcw size={14} />
              重新练习
            </button>
            <button
              onClick={() => navigate('/wrong-note-summary')}
              className="btn-primary"
            >
              查看错题分析
            </button>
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
    const diffLabel = adaptiveDifficulty === 'easy' ? '简单' : adaptiveDifficulty === 'medium' ? '中等' : '困难';
    const dueReviews = useWeaknessStore.getState().getDueReviews();

    return (
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <button onClick={() => store.reset()} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
              <ArrowLeft size={16} />
            </button>
            <span className="text-body-sm-medium" style={{ color: 'var(--color-steel)' }}>{modeLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 px-2 py-1 rounded-md" style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-charcoal)' }}>
              <TrendingUp size={12} />
              <span className="text-caption">{diffLabel}</span>
            </div>
            {dueReviews.length > 0 && (
              <button
                onClick={() => navigate('/weakness')}
                className="flex items-center gap-1 px-2 py-1 rounded-md transition-colors"
                style={{ backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)' }}
              >
                <AlertTriangle size={12} />
                <span className="text-caption-bold">{dueReviews.length}</span>
              </button>
            )}
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{current}/{total}</span>
          </div>
        </div>

        <div className="w-full rounded-full h-1" style={{ backgroundColor: 'var(--color-hairline)' }}>
          <div className="h-1 rounded-full transition-all" style={{ width: `${(current / total) * 100}%`, backgroundColor: 'var(--color-primary)' }} />
        </div>

        <PracticeCard
          question={q}
          onAnswer={handleSubmitAnswer}
          isAnswered={isAnswered}
          userAnswer={store.results[q.id]?.userAnswer}
        />

        <div className="flex items-center justify-between">
          <button onClick={handlePrev} disabled={store.currentIndex === 0}
            className="btn-secondary">
            <ArrowLeft size={14} /> 上一题
          </button>
          {isAnswered && (
            store.currentIndex < total - 1 ? (
              <button onClick={handleNext}
                className="btn-primary">
                下一题 <ArrowRight size={14} />
              </button>
            ) : (
              <button onClick={() => store.finishPractice()}
                className="btn-primary"
                style={{ backgroundColor: 'var(--color-success)' }}
              >
                查看结果
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  return null;
}
