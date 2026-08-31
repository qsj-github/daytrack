import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, BookOpen, Search, Loader2, ArrowRight, Sparkles, ArrowLeft, Trash2 } from 'lucide-react';
import { cn } from '@/utils/cn';
import { ROUTES } from '@/constants/routes';
import { useSettingsStore } from '@/store/useSettingsStore';
import { qaHistoryService } from '@/services/qaHistoryService';
import { safeId } from '@/utils/uuid';
import type { QARecord } from '@/types';

const KNOWLEDGE_TOPICS = [
  { id: 'ds', name: '数据结构', icon: '🌳' },
  { id: 'co', name: '计算机组成原理', icon: '💻' },
  { id: 'network', name: '计算机网络', icon: '🌐' },
  { id: 'os', name: '操作系统', icon: '⚙️' },
];

export const KnowledgeQAPage: React.FC = () => {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QARecord[]>([]);
  const { settings: appSettings, fetchSettings } = useSettingsStore();

  // 挂载时加载设置，避免直接进入本页时 settings 为空导致提问无响应
  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // 历史持久化在 qaHistory 表（v19）；切换科目时按 subject 过滤重载
  useEffect(() => {
    qaHistoryService
      .getAll(selectedSubject)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [selectedSubject]);

  const handleAsk = useCallback(async () => {
    if (!question.trim()) return;
    if (!appSettings) {
      setError('设置加载中，请稍后重试');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { answerKnowledgeQuestion } = await import('@/services/aiWithRAG');
      const result = await answerKnowledgeQuestion(
        question,
        appSettings,
        selectedSubject
      );
      const record: QARecord = {
        id: safeId(),
        query: question,
        answer: result.answer,
        sources: (result.sources ?? []).map(text => ({
          text,
          score: 0,
          collection: '',
          metadata: {},
        })),
        subject: selectedSubject,
        createdAt: Date.now(),
      };
      // 持久化失败不阻塞展示（下次进入历史会少这一条，但不影响本次会话）
      await qaHistoryService.add(record).catch(() => undefined);
      setHistory(prev => [record, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setLoading(false);
    }
  }, [question, selectedSubject, appSettings]);

  const handleClearHistory = useCallback(async () => {
    await qaHistoryService.clearBySubject(selectedSubject);
    setHistory([]);
  }, [selectedSubject]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate(ROUTES.LEARNING_HUB)}
          className="flex items-center gap-1 text-caption-bold transition-colors hover:opacity-70 mb-4"
          style={{ color: 'var(--color-steel)' }}
        >
          <ArrowLeft size={16} />
          返回学习资源
        </button>
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-4">
            <Sparkles className="w-8 h-8 text-blue-500" />
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">知识问答</h1>
          </div>
          <p className="text-gray-600 dark:text-gray-400">基于教材内容的智能问答，帮你理解知识点</p>
        </div>

        <div className="flex flex-wrap gap-2 justify-center mb-6">
          <button
            onClick={() => setSelectedSubject(undefined)}
            className={cn(
              'px-4 py-2 rounded-full text-sm font-medium transition-colors',
              !selectedSubject
                ? 'bg-blue-500 text-white'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            )}
          >全部科目</button>
          {KNOWLEDGE_TOPICS.map(topic => (
            <button
              key={topic.id}
              onClick={() => setSelectedSubject(topic.id === selectedSubject ? undefined : topic.id)}
              className={cn(
                'px-4 py-2 rounded-full text-sm font-medium transition-colors',
                selectedSubject === topic.id
                  ? 'bg-blue-500 text-white'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              )}
            >{topic.icon} {topic.name}</button>
          ))}
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-4 mb-6">
          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !loading && handleAsk()}
              placeholder="输入你的问题，例如：什么是二叉树的遍历？"
              className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 text-lg"
              disabled={loading}
            />
            <button
              onClick={handleAsk}
              disabled={!question.trim() || loading}
              className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium"
            >
              {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> 思考中...</> : <><Search className="w-5 h-5" /> 提问</>}
            </button>
          </div>
          {error && <div className="mt-3 text-red-500 text-sm p-3 bg-red-50 dark:bg-red-900/20 rounded-md">{error}</div>}
        </div>

        {history.length === 0 && (
          <div className="mb-8">
            <h3 className="text-sm font-medium text-gray-500 mb-3">热门问题</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {['什么是二叉树的遍历？', 'TCP 三次握手的过程是什么？', '什么是虚拟内存？', 'CPU 流水线冲突有哪些类型？'].map((q, idx) => (
                <button key={idx} onClick={() => setQuestion(q)} className="text-left p-3 bg-white dark:bg-gray-800 rounded-lg hover:shadow-md transition-shadow text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 text-blue-500" /> {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-gray-500">问答记录（{history.length}）</h3>
            <button
              onClick={() => void handleClearHistory()}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-500 transition-colors"
            >
              <Trash2 size={14} /> 清空记录
            </button>
          </div>
        )}

        <div className="space-y-6">
          {history.map(record => (
            <div key={record.id} className="bg-white dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
              <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border-b border-blue-100 dark:border-blue-800">
                <div className="flex items-start gap-3">
                  <MessageCircle className="w-5 h-5 text-blue-500 mt-0.5" />
                  <p className="text-gray-900 dark:text-white font-medium">{record.query}</p>
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-purple-500 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{record.answer}</p>
                    {record.sources.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <BookOpen className="w-3 h-3" /> <span>参考来源：</span>
                        </div>
                        <ul className="mt-1 space-y-1">
                          {record.sources.map((source, idx) => (
                            <li key={idx} className="text-xs text-gray-500 pl-4">• {source.text}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="px-4 py-2 bg-gray-50 dark:bg-gray-700 text-xs text-gray-500">
                {new Date(record.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
