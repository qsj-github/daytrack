import { useEffect, useState } from 'react';
import { Sparkles, Loader2, AlertCircle, CheckCircle, XCircle, RotateCw, FileQuestion } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { useXPStore } from '../store/useXPStore';
import { generatePracticeQuestions } from '../services/ai';
import { extractArticleContent, extractPDFContent } from '../services/contentExtractor';
import { type StudyMaterial, type PracticeQuestion } from '../types';

export function AiPracticePanel({ material }: { material: StudyMaterial }) {
  const { settings, fetchSettings } = useSettingsStore();
  const { addXP, fetchProfile } = useXPStore();

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<Record<string, boolean>>({});
  const [showResults, setShowResults] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleGenerate = async () => {
    if (!settings?.aiApiKey) {
      setError('请先在设置页面配置 AI API Key');
      return;
    }

    setIsGenerating(true);
    setError(null);
    setQuestions([]);
    setUserAnswers({});
    setSubmitted({});
    setShowResults(false);

    try {
      let content = '';
      if (material.type === 'article' && material.url) {
        content = await extractArticleContent(material.url, settings.corsProxyUrl || undefined);
      } else if (material.type === 'pdf' && material.pdfData) {
        const file = new File([material.pdfData], `${material.title}.pdf`, { type: 'application/pdf' });
        content = await extractPDFContent(file);
      }

      if (!content || content.trim().length === 0) {
        setError('无法从资料中提取内容，请确认资料可访问');
        return;
      }

      const result = await generatePracticeQuestions(content, settings, material.title, 5);
      setQuestions(result);

      await addXP('ai-practice', 20, `练习 ${material.title}`);
      await fetchProfile();
    } catch (err) {
      console.error('生成练习题失败:', err);
      setError(err instanceof Error ? err.message : '生成练习题失败，请重试');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAnswerChange = (questionId: string, answer: string) => {
    setUserAnswers(prev => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmit = () => {
    const newSubmitted: Record<string, boolean> = {};
    questions.forEach(q => { newSubmitted[q.id] = true; });
    setSubmitted(newSubmitted);
    setShowResults(true);
  };

  const handleReset = () => {
    setUserAnswers({});
    setSubmitted({});
    setShowResults(false);
  };

  const isCorrect = (q: PracticeQuestion) => {
    const userAns = (userAnswers[q.id] || '').trim().toLowerCase();
    const correctAns = q.answer.trim().toLowerCase();
    if (q.type === 'choice') {
      return userAns === correctAns || userAns === correctAns.replace(/^[a-d]\.\s*/, '');
    }
    return userAns === correctAns;
  };

  const score = questions.filter(isCorrect).length;
  const hasQuestions = questions.length > 0;

  return (
    <section className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
          <FileQuestion size={14} className="text-primary-500" />
          练习题
        </h3>

        {questions.length > 0 && !isGenerating && (
          <button
            onClick={handleGenerate}
            className="flex items-center gap-1 text-xs text-gray-400 hover:text-primary-600 transition-colors"
            title="重新生成"
          >
            <RotateCw size={12} />
            重新生成
          </button>
        )}
      </div>

      {isGenerating && (
        <div className="flex items-center justify-center py-8">
          <div className="flex items-center gap-3 text-gray-500">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-sm">正在生成练习题...</span>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-xl text-red-600 dark:text-red-400">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {!isGenerating && !hasQuestions && !error && (
        <div className="text-center py-6">
          <p className="text-sm text-gray-400 mb-4">
            基于这篇资料，AI 为你生成练习题来巩固知识
          </p>
          <button
            onClick={handleGenerate}
            disabled={!settings?.aiApiKey}
            className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all hover:scale-105 disabled:scale-100"
          >
            <Sparkles size={16} />
            {settings?.aiApiKey ? '生成练习题' : '请先配置 AI Key'}
          </button>
        </div>
      )}

      {hasQuestions && !isGenerating && (
        <div className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="p-4 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700"
            >
              <div className="flex items-start gap-2 mb-3">
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 text-xs font-bold flex items-center justify-center">
                  {idx + 1}
                </span>
                <div className="flex-1">
                  <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase">
                    {q.type === 'choice' ? '选择题' : q.type === 'fill-blank' ? '填空题' : '简答题'}
                  </span>
                  <p className="text-sm text-gray-800 dark:text-gray-200 mt-1">{q.question}</p>
                </div>
              </div>

              {q.type === 'choice' && q.options && (
                <div className="space-y-2 ml-8">
                  {q.options.map((opt, optIdx) => {
                    const optLetter = opt.charAt(0);
                    const isSelected = userAnswers[q.id] === optLetter;
                    const isAnswer = submitted[q.id] && optLetter === q.answer.charAt(0).toUpperCase();
                    const isWrong = submitted[q.id] && isSelected && !isAnswer;

                    return (
                      <label
                        key={optIdx}
                        className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                          isAnswer ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800' :
                          isWrong ? 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800' :
                          isSelected ? 'bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800' :
                          'hover:bg-gray-100 dark:hover:bg-gray-700 border border-transparent'
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          value={optLetter}
                          checked={isSelected}
                          onChange={() => !submitted[q.id] && handleAnswerChange(q.id, optLetter)}
                          disabled={!!submitted[q.id]}
                          className="w-4 h-4 text-primary-600"
                        />
                        <span className="text-sm text-gray-700 dark:text-gray-300">{opt}</span>
                        {isAnswer && <CheckCircle size={14} className="text-green-500 ml-auto" />}
                        {isWrong && <XCircle size={14} className="text-red-500 ml-auto" />}
                      </label>
                    );
                  })}
                </div>
              )}

              {q.type === 'fill-blank' && (
                <div className="ml-8">
                  <input
                    type="text"
                    value={userAnswers[q.id] || ''}
                    onChange={e => handleAnswerChange(q.id, e.target.value)}
                    disabled={!!submitted[q.id]}
                    placeholder="请输入答案..."
                    className={`w-full px-3 py-2 text-sm rounded-lg border transition-colors ${
                      submitted[q.id]
                        ? isCorrect(q)
                          ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                          : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                        : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 focus:border-primary-500 focus:ring-1 focus:ring-primary-500'
                    }`}
                  />
                  {submitted[q.id] && (
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                      正确答案：{q.answer}
                    </p>
                  )}
                </div>
              )}

              {q.type === 'short-answer' && (
                <div className="ml-8">
                  <textarea
                    value={userAnswers[q.id] || ''}
                    onChange={e => handleAnswerChange(q.id, e.target.value)}
                    disabled={!!submitted[q.id]}
                    placeholder="请输入你的回答..."
                    rows={3}
                    className={`w-full px-3 py-2 text-sm rounded-lg border transition-colors resize-none ${
                      submitted[q.id]
                        ? isCorrect(q)
                          ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                          : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
                        : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 focus:border-primary-500 focus:ring-1 focus:ring-primary-500'
                    }`}
                  />
                  {submitted[q.id] && (
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                      参考答案：{q.answer}
                    </p>
                  )}
                </div>
              )}

              {submitted[q.id] && q.explanation && (
                <div className="ml-8 mt-2 p-2 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                  <p className="text-xs text-blue-600 dark:text-blue-400">
                    <span className="font-bold">解析：</span>{q.explanation}
                  </p>
                </div>
              )}
            </div>
          ))}

          {showResults && (
            <div className="text-center p-4 bg-primary-50 dark:bg-primary-900/20 rounded-xl">
              <p className="text-lg font-bold text-primary-600 dark:text-primary-400">
                得分：{score} / {questions.length}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {score === questions.length ? '全部正确！' : score >= questions.length / 2 ? '不错，继续加油！' : '再复习一下资料吧'}
              </p>
            </div>
          )}

          <div className="flex justify-center gap-3 pt-2">
            {!showResults ? (
              <button
                onClick={handleSubmit}
                disabled={Object.keys(userAnswers).length < questions.length}
                className="px-6 py-2 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all"
              >
                提交答案
              </button>
            ) : (
              <button
                onClick={handleReset}
                className="px-6 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 text-sm font-bold rounded-xl transition-all"
              >
                重新作答
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
