import React, { useState, useCallback, useEffect, useRef } from 'react';
import { MessageCircle, Send, Loader2, BookOpen, Trash2, AlertCircle } from 'lucide-react';
import { cn } from '@/utils/cn';
import {
  streamChat,
  ragChat,
  QuotaError,
  type RAGSource,
  type ChatMessage as RAGChatMessage,
} from '@/services/rag/streamService';
import { qaHistoryService } from '@/services/qaHistoryService';

// ────────────────────────── 类型定义 ──────────────────────────

/** 对话消息（包含 RAG 来源） */
interface QAMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: RAGSource[];
  timestamp: number;
}

interface KnowledgeQAPanelProps {
  subject?: string;
  className?: string;
}

// ────────────────────────── 辅助函数 ──────────────────────────

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 判断是否为额度超限错误（429） */
function isQuotaError(err: unknown): boolean {
  if (err instanceof QuotaError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('额度') ||
    msg.includes('limit') ||
    msg.includes('quota') ||
    msg.includes('超限')
  );
}

/** 从额度错误生成用户友好提示 */
function quotaErrorMessage(err: unknown): string {
  if (err instanceof QuotaError) return err.toUserMessage();
  return '今日 AI 额度已用完，请稍后再试。';
}

/** 将对话消息转换为 RAG history 参数（保留最近 3 轮） */
function buildHistory(messages: QAMessage[]): RAGChatMessage[] {
  // 取最近 3 轮（6 条消息：user + assistant）
  const recent = messages.slice(-6);
  return recent
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));
}

// ────────────────────────── 来源展示子组件 ──────────────────────────

const SourceList: React.FC<{ sources: RAGSource[] }> = ({ sources }) => {
  if (!sources || sources.length === 0) return null;
  return (
    <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-600">
      <div className="flex items-center gap-1 text-xs text-gray-500">
        <BookOpen className="w-3 h-3" />
        <span>参考来源：</span>
      </div>
      <ul className="mt-1 space-y-1">
        {sources.map((source, idx) => (
          <li key={idx} className="text-xs text-gray-500 pl-4">
            • {source.text.length > 120 ? `${source.text.slice(0, 120)}...` : source.text}
            {source.metadata?.chapter ? `（${source.metadata.chapter}）` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
};

// ────────────────────────── 主组件 ──────────────────────────

export const KnowledgeQAPanel: React.FC<KnowledgeQAPanelProps> = ({
  subject,
  className,
}) => {
  const [messages, setMessages] = useState<QAMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  // 流式累加 ref —— 避免 token 高频更新导致性能问题
  const streamingRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);

  // 自动滚动到底部
  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  // 页面加载时从 IndexedDB 恢复历史
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const records = await qaHistoryService.getAll(subject);
        if (cancelled) return;
        // 将历史记录展开为对话消息（records 按 createdAt 降序，需反转为升序展示）
        const restored: QAMessage[] = [];
        for (const r of records.reverse()) {
          restored.push({
            id: `${r.id}-q`,
            role: 'user',
            content: r.query,
            timestamp: r.createdAt,
          });
          restored.push({
            id: `${r.id}-a`,
            role: 'assistant',
            content: r.answer,
            sources: r.sources,
            timestamp: r.createdAt,
          });
        }
        setMessages(restored);
      } catch (err) {
        console.warn('加载历史记录失败:', err);
      } finally {
        if (!cancelled) setHistoryLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subject]);

  // 清理 requestAnimationFrame
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  /** 通过 requestAnimationFrame 刷新流式内容到 state */
  const flushStreaming = useCallback(
    (assistantId: string) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        const snapshot = streamingRef.current;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: snapshot } : m)),
        );
      });
    },
    [],
  );

  const handleSend = useCallback(async () => {
    const query = input.trim();
    if (!query || loading) return;

    setError(null);
    setInput('');

    // 添加用户消息
    const userMsg: QAMessage = {
      id: generateId(),
      role: 'user',
      content: query,
      timestamp: Date.now(),
    };

    // 添加占位的 assistant 消息（流式填充）
    const assistantId = generateId();
    const assistantMsg: QAMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    // 构建历史上下文（在添加新消息之前取）
    const history = buildHistory(messages);

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setLoading(true);
    streamingRef.current = '';

    let finalSources: RAGSource[] = [];
    let streamSucceeded = false;
    // 保存最终回答内容用于持久化（streamingRef 会在 finally 中清空，不能直接读取）
    let finalContent = '';

    try {
      await streamChat(query, subject, history, {
        onToken: (token: string) => {
          streamingRef.current += token;
          flushStreaming(assistantId);
        },
        onDone: (sources: RAGSource[]) => {
          finalSources = sources;
          streamSucceeded = true;
          // 保存最终内容，用于持久化
          finalContent = streamingRef.current;
          // 最终刷新一次，确保完整内容渲染
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: streamingRef.current, sources }
                : m,
            ),
          );
        },
        onError: (err: Error) => {
          throw err;
        },
      });
    } catch (streamErr) {
      // 429 额度超限 —— 直接展示友好提示，不降级
      if (isQuotaError(streamErr)) {
        const quotaMsg = quotaErrorMessage(streamErr);
        finalContent = quotaMsg;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: quotaMsg } : m,
          ),
        );
        setError(quotaMsg);
        return;
      }

      // 流式失败 —— 降级为非流式 ragChat
      if (!streamSucceeded) {
        try {
          const result = await ragChat(query, subject, history);
          finalSources = result.sources;
          finalContent = result.answer;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: result.answer, sources: result.sources } : m,
            ),
          );
        } catch (fallbackErr) {
          if (isQuotaError(fallbackErr)) {
            const quotaMsg = quotaErrorMessage(fallbackErr);
            finalContent = quotaMsg;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: quotaMsg } : m)),
            );
            setError(quotaMsg);
          } else {
            const errMsg = fallbackErr instanceof Error ? fallbackErr.message : '请求失败';
            finalContent = `请求失败：${errMsg}`;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: `请求失败：${errMsg}` } : m)),
            );
            setError(errMsg);
          }
          return;
        }
      }
    } finally {
      setLoading(false);
      streamingRef.current = '';
    }

    // 持久化到 IndexedDB（使用 finalContent 而非已清空的 streamingRef）
    try {
      await qaHistoryService.add({
        id: assistantId,
        query,
        answer: finalContent,
        sources: finalSources,
        subject,
        createdAt: Date.now(),
      });
    } catch (err) {
      console.warn('保存历史记录失败:', err);
    }
  }, [input, loading, messages, subject, flushStreaming]);

  /** 清空历史 */
  const handleClear = useCallback(async () => {
    if (loading) return;
    setMessages([]);
    setError(null);
    try {
      // 只清空当前科目的历史，保留其他科目
      await qaHistoryService.clearBySubject(subject);
    } catch (err) {
      console.warn('清空历史记录失败:', err);
    }
  }, [loading, subject]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  return (
    <div className={cn('bg-white dark:bg-gray-800 rounded-lg shadow-md p-4 flex flex-col', className)}>
      {/* ── 头部 ── */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-blue-500" />
          <h3 className="font-medium">知识问答</h3>
          {subject && (
            <span className="text-xs px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              {subject}
            </span>
          )}
        </div>
        {messages.length > 0 && (
          <button
            onClick={handleClear}
            disabled={loading}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-red-500 disabled:opacity-50 transition-colors"
            title="清空历史"
          >
            <Trash2 className="w-3.5 h-3.5" />
            清空
          </button>
        )}
      </div>

      {/* ── 消息列表 ── */}
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto mb-4 min-h-[200px] max-h-[400px]"
      >
        {!historyLoaded ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 text-sm gap-2">
            <MessageCircle className="w-8 h-8 opacity-40" />
            <p>{subject ? `询问${subject}相关问题...` : '输入你的问题开始对话'}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  'flex',
                  msg.role === 'user' ? 'justify-end' : 'justify-start',
                )}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-lg px-3 py-2 text-sm',
                    msg.role === 'user'
                      ? 'bg-blue-500 text-white'
                      : 'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300',
                  )}
                >
                  <p className="whitespace-pre-wrap break-words">
                    {msg.content}
                    {loading && msg.role === 'assistant' && msg.content === '' && (
                      <span className="inline-flex items-center gap-1 text-gray-400">
                        <span className="w-1.5 h-1.5 rounded-full animate-bounce bg-gray-400" style={{ animationDelay: '0ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full animate-bounce bg-gray-400" style={{ animationDelay: '150ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full animate-bounce bg-gray-400" style={{ animationDelay: '300ms' }} />
                      </span>
                    )}
                    {loading &&
                      msg.role === 'assistant' &&
                      msg.content !== '' &&
                      msg.id === messages[messages.length - 1]?.id && (
                        <span className="inline-block w-1.5 h-3.5 ml-0.5 animate-pulse bg-gray-400 align-middle" />
                      )}
                  </p>
                  {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                    <SourceList sources={msg.sources} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 错误提示 ── */}
      {error && (
        <div className="flex items-start gap-2 text-red-500 text-sm mb-3 p-3 bg-red-50 dark:bg-red-900/20 rounded-md">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* ── 输入区 ── */}
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={subject ? `询问${subject}相关问题...` : '输入你的问题...'}
          className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 text-sm"
          disabled={loading}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || loading}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
