import { useState, useEffect, useRef } from 'react';
import { X, Send, Loader2, MessageCircle, PanelRightClose } from 'lucide-react';
import { streamChat, ragChat, QuotaError, type RAGSource } from '@/services/rag/streamService';
import { renderMathHtml } from '@/utils/mathHtml';

interface DrawerMessage {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  sources?: RAGSource[];
  error?: boolean;
}

interface Props {
  subject: string;
  nodeId: string;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function ChapterQADrawer({ subject, nodeId, onClose, collapsed = false, onToggleCollapse }: Props) {
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // 降级兜底序号守卫:章节切换/组件重置时递增,迟到的 ragChat 兜底结果
  // 按过期丢弃,不写入已清空的消息列表,也不触碰新请求的 streaming/abortRef
  const fallbackSeqRef = useRef(0);

  // 章节切换时清空当前抽屉 state（不删 IndexedDB 历史）
  // 关闭抽屉时组件卸载，state 自动销毁（B7 决策：章节 QA 是临时辅导）
  useEffect(() => {
    setMessages([]);
    setInput('');
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    // abort 后 streamChat 走 signal.aborted 静默返回路径，不会触发 onError，
    // 必须手动重置 streaming，否则抽屉永久转圈、输入框锁死。
    setStreaming(false);
    fallbackSeqRef.current += 1;
  }, [nodeId]);

  // 关闭时取消进行中的请求
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleSend = async () => {
    if (!input.trim() || streaming) return;
    const query = input.trim();
    setInput('');
    setStreaming(true);
    setMessages((m) => [...m, { role: 'user', content: query }]);

    const controller = new AbortController();
    abortRef.current = controller;

    // 中断提示的统一落点:保留已生成内容追加提示,否则插入独立错误消息
    const appendError = (errorMsg: string) => {
      setMessages((m) => {
        const last = m[m.length - 1];
        if (last?.role === 'assistant' && last.streaming && last.content) {
          return [...m.slice(0, -1), {
            ...last,
            streaming: false,
            content: last.content + '\n\n[回答中断：' + errorMsg + ']',
          }];
        }
        return [...m, { role: 'assistant', content: errorMsg, error: true }];
      });
    };

    await streamChat(
      query,
      subject,
      // 只传最近 3 轮对话，避免长 context
      messages.slice(-3).map((m) => ({ role: m.role, content: m.content })),
      {
        onToken: (token) => {
          setMessages((m) => {
            const last = m[m.length - 1];
            if (last?.role === 'assistant' && last.streaming) {
              return [...m.slice(0, -1), { ...last, content: last.content + token }];
            }
            return [...m, { role: 'assistant', content: token, streaming: true }];
          });
        },
        onDone: (sources) => {
          setMessages((m) => {
            const last = m[m.length - 1];
            if (!last) return m;
            return [...m.slice(0, -1), { ...last, streaming: false, sources }];
          });
          setStreaming(false);
          abortRef.current = null;
        },
        onError: (err) => {
          // 429 额度错误不降级重试,直接提示
          if (err instanceof QuotaError) {
            appendError(`今日 AI 问答次数已用尽（${err.used}/${err.limit}），明日重置`);
            setStreaming(false);
            abortRef.current = null;
            return;
          }
          // 流式失败降级为非流式 ragChat（与 AIChatPanel 行为一致）
          const fallbackSeq = fallbackSeqRef.current;
          const isStale = () => fallbackSeqRef.current !== fallbackSeq;
          (async () => {
            try {
              const result = await ragChat(query, subject, messages.slice(-3).map((m) => ({ role: m.role, content: m.content })));
              if (isStale()) return; // 章节已切换/抽屉已重置:丢弃迟到结果
              setMessages((m) => {
                const last = m[m.length - 1];
                if (last?.role === 'assistant' && last.streaming) {
                  return [...m.slice(0, -1), {
                    ...last,
                    streaming: false,
                    content: result.answer || '（AI 未返回内容）',
                    sources: result.sources,
                  }];
                }
                return m;
              });
            } catch (fallbackErr) {
              if (isStale()) return;
              appendError(
                fallbackErr instanceof QuotaError
                  ? `今日 AI 问答次数已用尽（${fallbackErr.used}/${fallbackErr.limit}），明日重置`
                  : '请求失败，请稍后重试'
              );
            } finally {
              if (!isStale()) {
                // 过期时不重置:streaming 已由 [nodeId] effect 复位,
                // 且 abortRef 可能已指向新请求的 controller
                setStreaming(false);
                abortRef.current = null;
              }
            }
          })();
        },
      },
      controller.signal,
    );
  };

  if (collapsed) {
    return (
      <button
        type="button"
        className="h-full w-12 flex flex-col items-center border-l cursor-pointer hover:opacity-80 flex-shrink-0"
        style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
        onClick={onToggleCollapse}
        title="问 AI"
        aria-label="展开 AI 问答"
      >
        <div className="mt-4 flex flex-col items-center gap-1">
          <MessageCircle size={18} style={{ color: 'var(--color-primary)' }} />
          <span className="text-[10px]" style={{ writingMode: 'vertical-rl', color: 'var(--color-steel)' }}>问AI</span>
        </div>
      </button>
    );
  }

  return (
    <div
      className="h-full w-80 flex flex-col flex-shrink-0"
      style={{
        backgroundColor: 'var(--color-canvas)',
        borderLeft: '1px solid var(--color-hairline)',
        boxShadow: 'var(--shadow-xl)',
      }}
    >
      {/* 抽屉头部 */}
      <header
        className="flex items-center justify-between p-3 border-b"
        style={{ borderColor: 'var(--color-hairline)' }}
      >
        <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
          本节问答
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onToggleCollapse}
            className="p-1 rounded-md transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-steel)' }}
            title="收起"
            aria-label="收起 AI 问答"
          >
            <PanelRightClose size={16} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded-md transition-colors hover:bg-[var(--color-surface)]"
              style={{ color: 'var(--color-steel)' }}
              title="关闭"
              aria-label="关闭 AI 问答"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-center mt-8 gap-2">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--card-tint-lavender)' }}
            >
              <Send size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <p className="text-caption" style={{ color: 'var(--color-stone)' }}>
              问与本节相关的任何问题
            </p>
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className="max-w-[85%] px-3 py-2 rounded-lg text-body-sm"
              style={
                m.role === 'user'
                  ? {
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-on-dark)',
                    }
                  : m.error
                    ? {
                        backgroundColor: 'var(--card-tint-rose)',
                        color: 'var(--color-error)',
                        border: '1px solid var(--color-error)',
                      }
                    : {
                        backgroundColor: 'var(--color-surface)',
                        color: 'var(--color-ink)',
                      }
              }
            >
              <div
                dangerouslySetInnerHTML={{ __html: renderMathHtml(m.content) }}
              />
              {m.sources && m.sources.length > 0 && (
                <div
                  className="mt-2 pt-2 border-t text-micro"
                  style={{
                    borderColor: 'var(--color-hairline-soft)',
                    color: 'var(--color-steel)',
                  }}
                >
                  来源：{m.sources.length} 条教材段落
                </div>
              )}
            </div>
          </div>
        ))}
        {streaming && (
          <div className="flex justify-start">
            <Loader2
              size={14}
              className="animate-spin"
              style={{ color: 'var(--color-stone)' }}
            />
          </div>
        )}
      </div>

      {/* 输入栏 */}
      <footer
        className="border-t p-3"
        style={{
          borderColor: 'var(--color-hairline)',
          backgroundColor: 'var(--color-canvas)',
        }}
      >
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="问与本节相关的问题..."
            className="flex-1 px-3 py-2 rounded-md text-body-sm focus:outline-none focus:ring-1"
            style={{
              border: '1px solid var(--color-hairline-soft)',
              color: 'var(--color-ink)',
              backgroundColor: 'var(--color-canvas)',
            }}
            disabled={streaming}
          />
          <button
            onClick={handleSend}
            disabled={streaming || !input.trim()}
            className="btn-primary px-3 py-2 disabled:opacity-50"
          >
            <Send size={14} />
          </button>
        </div>
      </footer>
    </div>
  );
}
