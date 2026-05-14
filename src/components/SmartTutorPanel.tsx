import { useState, useRef, useEffect, type KeyboardEvent } from 'react';
import { Loader2, Send, X, BookOpen, Sparkles, Database, Wifi } from 'lucide-react';
import { cn } from '../utils/cn';
import { useSettingsStore } from '../store/useSettingsStore';
import { askWithQuestion } from '../services/rag';
import type { PracticeQuestion, RagSource } from '../types';

interface SmartTutorPanelProps {
  question: PracticeQuestion;
  userAnswer: string;
  isCorrect: boolean;
  onClose?: () => void;
}

export function SmartTutorPanel({ question, userAnswer, isCorrect, onClose }: SmartTutorPanelProps) {
  const { settings } = useSettingsStore();

  const [initialAnswer, setInitialAnswer] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadingPhase, setLoadingPhase] = useState<'indexing' | 'retrieving' | 'generating'>('retrieving');
  const [indexProgress, setIndexProgress] = useState<{ current: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<RagSource[]>([]);

  const [followUp, setFollowUp] = useState('');
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [conversation, setConversation] = useState<Array<{ role: string; content: string }>>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchInitialAnswer();
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [initialAnswer, conversation]);

  const fetchInitialAnswer = async () => {
    const siliconFlowKey = settings?.siliconFlowApiKey || '';
    const deepseekKey = settings?.deepseekApiKey || '';

    if (!siliconFlowKey && !deepseekKey) {
      setError(
        '🔑 请先在「设置」页面配置 API Key（二选一即可）：\n\n' +
        '方案 A（推荐，免费额度）:\n' +
        '  • SiliconFlow API Key → BGE-M3 Embedding\n' +
        '    注册: https://cloud.siliconflow.cn\n' +
        '    获取 API Key 后填入设置\n\n' +
        '方案 B（付费，更稳定）:\n' +
        '  • 复用现有 AI Provider 的 Embedding\n' +
        '    在设置中配置 Anthropic 或 OpenAI API Key'
      );
      setIsLoading(false);
      return;
    }

    try {
      const initialQuery = isCorrect
        ? '请分析这道我做对了的题目，梳理考点、知识体系和变式题。'
        : '我答错了这道题，请帮我分析错误原因、讲解正确思路。';

      const { answer, sources: resultSources } = await askWithQuestion(
        initialQuery,
        {
          id: question.id,
          question: question.question,
          options: question.options,
          answer: question.answer,
          explanation: question.explanation,
          subject: question.subject,
          chapter: question.chapter,
          difficulty: question.difficulty,
        },
        [],
        {
          siliconFlow: siliconFlowKey,
          deepseek: deepseekKey,
        },
        (current, total) => {
          setLoadingPhase('indexing');
          setIndexProgress({ current, total });
        },
      );

      setInitialAnswer(answer);
      setSources(resultSources);
      setConversation([{ role: 'assistant', content: answer }]);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Failed to fetch')) {
        setError(
          '🌐 网络请求失败，请检查网络连接。\n\n' +
          'Embedding API: api.siliconflow.cn\n' +
          'LLM API: api.deepseek.com\n\n' +
          '这两个都是国内可以直接访问的 API。'
        );
      } else {
        setError(err instanceof Error ? err.message : '请求失败');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUp = async () => {
    if (!followUp.trim()) return;
    setIsFollowUpLoading(true);

    const siliconFlowKey = settings?.siliconFlowApiKey || '';
    const deepseekKey = settings?.deepseekApiKey || '';

    try {
      const { answer, sources: resultSources } = await askWithQuestion(
        followUp,
        {
          id: question.id,
          question: question.question,
          options: question.options,
          answer: question.answer,
          explanation: question.explanation,
          subject: question.subject,
          chapter: question.chapter,
          difficulty: question.difficulty,
        },
        conversation.map((m) => ({ role: m.role, content: m.content })),
        {
          siliconFlow: siliconFlowKey,
          deepseek: deepseekKey,
        },
      );

      setConversation((prev) => [
        ...prev,
        { role: 'user', content: followUp },
        { role: 'assistant', content: answer },
      ]);
      setSources(resultSources);
      setFollowUp('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '追问失败');
    } finally {
      setIsFollowUpLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-lg flex items-center justify-center">
            <Sparkles size={14} className="text-white" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">AI 智能答疑</span>
          <span className="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold rounded">
            纯前端
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-[10px] text-gray-400" title="Embedding: SiliconFlow BGE-M3 · LLM: DeepSeek">
            <Wifi size={10} />
          </span>
          {onClose && (
            <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div ref={containerRef} className="p-5 max-h-[500px] overflow-y-auto space-y-4">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-8">
            <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl flex items-center justify-center shadow-lg mb-4 animate-pulse">
              {loadingPhase === 'indexing' ? (
                <Database size={22} className="text-white" />
              ) : (
                <Loader2 size={22} className="text-white animate-spin" />
              )}
            </div>
            <p className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-1">
              {loadingPhase === 'indexing' ? '正在构建知识库...' : '正在分析题目...'}
            </p>
            <p className="text-xs text-gray-400">
              {loadingPhase === 'indexing' && indexProgress
                ? `已索引 ${indexProgress.current}/${indexProgress.total} 条知识`
                : loadingPhase === 'retrieving'
                  ? '混合检索中（BM25 + 向量）'
                  : 'DeepSeek 生成回答中...'}
            </p>
            {loadingPhase === 'indexing' && indexProgress && (
              <div className="w-48 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full mt-2 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${(indexProgress.current / indexProgress.total) * 100}%` }}
                />
              </div>
            )}
          </div>
        ) : error ? (
          <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30 rounded-xl p-4">
            <p className="text-sm text-amber-700 dark:text-amber-400 whitespace-pre-wrap">{error}</p>
            <button
              onClick={fetchInitialAnswer}
              className="mt-3 px-4 py-2 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 text-xs font-bold rounded-xl hover:bg-amber-200 dark:hover:bg-amber-900/50 transition-all"
            >
              重试
            </button>
          </div>
        ) : (
          <>
            {sources.length > 0 && (
              <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-xl p-3">
                <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400 mb-2 flex items-center gap-1.5">
                  <BookOpen size={12} />
                  检索到 {sources.length} 条参考知识
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {sources.map((src, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[10px] rounded-full truncate max-w-[200px]"
                      title={`相关度: ${(src.relevance * 100).toFixed(1)}%`}
                    >
                      {src.title}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
              {initialAnswer}
            </div>

            {conversation.slice(1).map((msg, idx) => (
              <div
                key={idx}
                className={cn(
                  'rounded-xl p-3',
                  msg.role === 'user'
                    ? 'bg-primary-50 dark:bg-primary-900/20 ml-8'
                    : 'bg-gray-50 dark:bg-gray-800/50 mr-8'
                )}
              >
                <p className="text-[11px] font-bold text-gray-400 mb-1">
                  {msg.role === 'user' ? '你的追问' : 'AI 答疑'}
                </p>
                <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="px-5 py-3 border-t border-gray-100 dark:border-gray-800">
        <div className="flex gap-2">
          <input
            type="text"
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleFollowUp();
              }
            }}
            placeholder="继续追问（Ctrl+Enter 发送）..."
            disabled={isFollowUpLoading}
            className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent disabled:opacity-50 transition-all"
          />
          <button
            onClick={handleFollowUp}
            disabled={isFollowUpLoading || !followUp.trim()}
            className="p-2.5 bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 disabled:from-gray-300 disabled:to-gray-300 dark:disabled:from-gray-700 dark:disabled:to-gray-700 text-white rounded-xl transition-all disabled:cursor-not-allowed"
          >
            {isFollowUpLoading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
}
