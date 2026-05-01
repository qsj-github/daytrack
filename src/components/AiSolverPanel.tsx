import { useState, useRef, useEffect } from 'react';
import { Loader2, Send, X, Bot } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { getBaseUrl, isAnthropicFormat } from '../services/ai';
import type { PracticeQuestion } from '../types';

interface AiSolverPanelProps {
  question: PracticeQuestion;
  userAnswer: string;
  isCorrect: boolean;
  onClose?: () => void;
}

const SUBJECT_NAMES: Record<string, string> = {
  'data-structure': '数据结构',
  'operating-system': '操作系统',
  'computer-organization': '计算机组成原理',
  'computer-network': '计算机网络',
  'circuit': '电路分析',
};

function buildSolverPrompt(q: PracticeQuestion, userAnswer: string): string {
  const subjectName = SUBJECT_NAMES[q.subject] || q.subject;
  return `你是一位专注于 408 计算机考研的解题导师，专门解析${subjectName}等科目。

请解析这道考研题目：

【题目】${q.question}
${q.options ? q.options.join('\n') : ''}

【正确答案】${q.answer}
【用户答案】${userAnswer}

请从考研备考角度解析：
1. 这道题的考点分析（对应哪个章节/知识点）
2. 详细解题思路和关键步骤
3. 如果用户答案错误，分析可能的错误原因
4. 相关知识点串联回顾
5. 给出一道类似的变式题（带答案）

请用中文回答。`;
}

export function AiSolverPanel({ question, userAnswer, isCorrect, onClose }: AiSolverPanelProps) {
  const { settings } = useSettingsStore();
  const [answer, setAnswer] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState('');
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchInitialAnswer();
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [answer, conversation]);

  const fetchInitialAnswer = async () => {
    if (!settings?.aiApiKey) {
      setError('请先在设置中配置 AI API Key');
      setIsLoading(false);
      return;
    }
    try {
      const baseUrl = getBaseUrl(settings);
      const anthropic = isAnthropicFormat(settings);
      const prompt = buildSolverPrompt(question, userAnswer);
      let url: string;
      let body: Record<string, unknown>;

      if (anthropic) {
        url = settings.corsProxyUrl ? `${settings.corsProxyUrl}${encodeURIComponent(`${baseUrl}/messages`)}` : `${baseUrl}/messages`;
        body = {
          model: settings.aiModel || 'claude-sonnet-4-20250514',
          max_tokens: 4096,
          messages: [{ role: 'user', content: prompt }],
        };
      } else {
        url = settings.corsProxyUrl ? `${settings.corsProxyUrl}${encodeURIComponent(`${baseUrl}/chat/completions`)}` : `${baseUrl}/chat/completions`;
        body = {
          model: settings.aiModel || 'gpt-4o',
          max_tokens: 4096,
          messages: [{ role: 'user', content: prompt }],
        };
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (anthropic) {
        headers['x-api-key'] = settings.aiApiKey;
        headers['anthropic-version'] = '2023-06-01';
        headers['anthropic-dangerous-direct-browser-access'] = 'true';
      } else {
        headers['Authorization'] = `Bearer ${settings.aiApiKey}`;
      }

      const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`AI 请求失败: ${response.status}`);

      const data = await response.json();
      const text = anthropic ? (data.content?.[0]?.text || '') : (data.choices?.[0]?.message?.content || '');
      setAnswer(text);
      setConversation([{ role: 'assistant', content: text }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUp = async () => {
    if (!followUp.trim() || !settings?.aiApiKey) return;
    setIsFollowUpLoading(true);
    try {
      const baseUrl = getBaseUrl(settings);
      const anthropic = isAnthropicFormat(settings);
      const messages = [...conversation.map(m => ({ role: m.role, content: m.content })), { role: 'user', content: followUp }];
      let url: string;
      let body: Record<string, unknown>;

      if (anthropic) {
        url = settings.corsProxyUrl ? `${settings.corsProxyUrl}${encodeURIComponent(`${baseUrl}/messages`)}` : `${baseUrl}/messages`;
        body = { model: settings.aiModel || 'claude-sonnet-4-20250514', max_tokens: 2048, messages };
      } else {
        url = settings.corsProxyUrl ? `${settings.corsProxyUrl}${encodeURIComponent(`${baseUrl}/chat/completions`)}` : `${baseUrl}/chat/completions`;
        body = { model: settings.aiModel || 'gpt-4o', max_tokens: 2048, messages };
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (anthropic) {
        headers['x-api-key'] = settings.aiApiKey;
        headers['anthropic-version'] = '2023-06-01';
        headers['anthropic-dangerous-direct-browser-access'] = 'true';
      } else {
        headers['Authorization'] = `Bearer ${settings.aiApiKey}`;
      }

      const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`请求失败: ${response.status}`);

      const data = await response.json();
      const text = anthropic ? (data.content?.[0]?.text || '') : (data.choices?.[0]?.message?.content || '');
      setConversation(prev => [...prev, { role: 'user', content: followUp }, { role: 'assistant', content: text }]);
      setFollowUp('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '追问失败');
    } finally {
      setIsFollowUpLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
      <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg flex items-center justify-center">
            <Bot size={14} className="text-white" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">AI 解题助手</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
            <X size={16} />
          </button>
        )}
      </div>

      <div ref={containerRef} className="p-5 max-h-[400px] overflow-y-auto space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="flex items-center gap-3 text-gray-500">
              <Loader2 size={20} className="animate-spin" />
              <span className="text-sm">AI 正在分析题目...</span>
            </div>
          </div>
        ) : error ? (
          <p className="text-sm text-red-500">{error}</p>
        ) : (
          <>
            <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
              {answer}
            </div>
            {conversation.slice(1).map((msg, idx) => (
              <div key={idx} className={`${msg.role === 'user' ? 'bg-primary-50 dark:bg-primary-900/20 rounded-xl p-3' : ''}`}>
                <p className="text-xs font-bold text-gray-400 mb-1">{msg.role === 'user' ? '你' : 'AI'}</p>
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
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleFollowUp(); } }}
            placeholder="追问 AI 解题助手..."
            disabled={isFollowUpLoading}
            className="flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
          />
          <button
            onClick={handleFollowUp}
            disabled={isFollowUpLoading || !followUp.trim()}
            className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 disabled:from-gray-300 disabled:to-gray-300 dark:disabled:from-gray-700 dark:disabled:to-gray-700 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed"
          >
            {isFollowUpLoading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
