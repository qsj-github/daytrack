import { useState, useRef, useEffect, useCallback, memo } from 'react';
import { MessageCircle, X, Send, Sparkles } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useSettingsStore } from '@/store/useSettingsStore';
import { callAIWithMessages } from '@/services/ai';
import type { ChatMessage } from '@/types/chat';

// ────────────────────────── props ──────────────────────────

export interface QuestionContext {
  id: string;
  question: string;
  subject?: string;
  chapter?: string;
}

interface AIChatPanelProps {
  questionContext: QuestionContext | null;
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
}

// ────────────────────────── helpers ──────────────────────────

/** Minimal markdown → HTML (bold, inline code, code blocks, line breaks) */
function renderMarkdown(text: string): string {
  // 1. HTML 实体转义 — 防止 XSS（必须在所有 markdown 转换之前）
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  // 2. code blocks ```...```
  html = html.replace(
    /```(\w*)\n?([\s\S]*?)```/g,
    '<pre class="rounded-lg p-3 text-xs overflow-x-auto my-2" style="background:var(--color-surface);color:var(--color-ink);border:1px solid var(--color-hairline)"><code>$2</code></pre>',
  );
  // inline code `...`
  html = html.replace(
    /`([^`]+)`/g,
    '<code class="px-1 py-0.5 rounded text-xs" style="background:var(--color-surface);color:var(--color-primary)">$1</code>',
  );
  // bold **...**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // line breaks
  html = html.replace(/\n/g, '<br/>');
  return html;
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const SYSTEM_INSTRUCTION =
  '你是考研408辅导老师，针对这道题目为学生提供对话式辅导。回答要简洁、有针对性，使用markdown格式。';

const SUGGESTED_PROMPTS = [
  '帮我分析这道题的考点',
  '为什么选 A 不选 B',
  '这道题的知识点是什么',
];

// ────────────────────────── sub-components ──────────────────────────

const TypingIndicator = memo(() => (
  <div className="flex items-start gap-2 mb-3">
    <div
      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
      style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
    >
      <Sparkles size={14} />
    </div>
    <div
      className="px-4 py-3 rounded-2xl rounded-tl-sm"
      style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-hairline)' }}
    >
      <div className="flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--color-steel)', animationDelay: '0ms' }} />
        <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--color-steel)', animationDelay: '150ms' }} />
        <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--color-steel)', animationDelay: '300ms' }} />
      </div>
    </div>
  </div>
));

// ────────────────────────── main component ──────────────────────────

export const AIChatPanel = memo<AIChatPanelProps>(
  ({ questionContext, isOpen, onClose, onToggle }) => {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);

    const listRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // auto-scroll on new messages
    useEffect(() => {
      const el = listRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, [messages, isLoading]);

    // focus textarea when drawer opens
    useEffect(() => {
      if (isOpen && textareaRef.current) {
        setTimeout(() => textareaRef.current?.focus(), 200);
      }
    }, [isOpen]);

    // messages ref — 避免 sendMessage 闭包过期
    const messagesRef = useRef(messages);
    messagesRef.current = messages;

    // mark first open for pulse hint
    useEffect(() => {
      if (isOpen && !hasOpened) setHasOpened(true);
    }, [isOpen, hasOpened]);

    // clear messages when question changes
    useEffect(() => {
      setMessages([]);
      setInput('');
    }, [questionContext?.id]);

    const sendMessage = useCallback(
      async (text: string) => {
        const trimmed = text.trim();
        if (!trimmed || isLoading) return;

        const settings = useSettingsStore.getState().settings;
        if (!settings?.aiApiKey) {
          const errorMsg: ChatMessage = {
            id: generateId(),
            role: 'assistant',
            content: '请先在设置中配置 AI API Key。',
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, errorMsg]);
          return;
        }

        const userMsg: ChatMessage = {
          id: generateId(),
          role: 'user',
          content: trimmed,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, userMsg]);
        setInput('');
        setIsLoading(true);

        try {
          // build conversation history with system context
          const contextParts = [questionContext?.question && `题目：${questionContext.question}`]
            .filter(Boolean);

          let systemPrefix = SYSTEM_INSTRUCTION;
          if (contextParts.length > 0) {
            systemPrefix += `\n\n${contextParts.join('\n')}`;
          }
          if (questionContext?.subject) {
            systemPrefix += `\n科目：${questionContext.subject}`;
          }
          if (questionContext?.chapter) {
            systemPrefix += `\n章节：${questionContext.chapter}`;
          }

          // 截断历史防止超出 context window（保留最近 20 条）
          const recentMessages = messagesRef.current.slice(-20);
          const apiMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [
            { role: 'user', content: `[系统指令] ${systemPrefix}` },
            ...recentMessages.map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: trimmed },
          ];

          const reply = await callAIWithMessages(settings, apiMessages, 2048);

          const assistantMsg: ChatMessage = {
            id: generateId(),
            role: 'assistant',
            content: reply || '（AI 未返回内容）',
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
        } catch (err) {
          const errorMsg: ChatMessage = {
            id: generateId(),
            role: 'assistant',
            content: `请求失败：${err instanceof Error ? err.message : '未知错误'}`,
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, errorMsg]);
        } finally {
          setIsLoading(false);
        }
      },
      [questionContext, isLoading],
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendMessage(input);
        }
      },
      [input, sendMessage],
    );

    const handleSuggestedPrompt = useCallback(
      (prompt: string) => {
        sendMessage(prompt);
      },
      [sendMessage],
    );

    const currentIdx = questionContext?.id
      ? parseInt(questionContext.id.split('-').pop() || '0', 10) + 1
      : null;

    return (
      <>
        {/* ── floating trigger button ── */}
        <button
          onClick={onToggle}
          className={cn(
            'fixed bottom-6 right-6 w-12 h-12 rounded-full flex items-center justify-center',
            'shadow-lg transition-all duration-200 hover:scale-110 active:scale-95',
            'z-50',
            isOpen && 'opacity-0 pointer-events-none scale-75',
          )}
          style={{
            backgroundColor: 'var(--color-primary)',
            color: 'var(--color-on-dark)',
          }}
          aria-label="打开 AI 辅导"
        >
          <MessageCircle size={20} />
          {/* pulse hint: only before first open */}
          {!hasOpened && (
            <span
              className="absolute inset-0 rounded-full animate-ping"
              style={{ backgroundColor: 'var(--color-primary)', opacity: 0.3 }}
            />
          )}
        </button>

        {/* ── backdrop ── */}
        {isOpen && (
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 transition-opacity duration-200"
            onClick={onClose}
            aria-hidden="true"
          />
        )}

        {/* ── drawer ── */}
        <div
          className={cn(
            'fixed top-0 right-0 h-full w-[380px] z-50 flex flex-col',
            'transition-transform duration-300 ease-in-out',
            isOpen ? 'translate-x-0' : 'translate-x-full',
          )}
          style={{
            backgroundColor: 'var(--color-bg, #fff)',
            borderLeft: '1px solid var(--color-hairline)',
            boxShadow: isOpen ? '-4px 0 24px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          {/* ── header ── */}
          <div
            className="flex items-center justify-between px-4 py-3 shrink-0"
            style={{ borderBottom: '1px solid var(--color-hairline)' }}
          >
            <div className="flex items-center gap-2">
              <Sparkles size={16} style={{ color: 'var(--color-primary)' }} />
              <span className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>
                AI 辅导
              </span>
              {questionContext && (
                <span
                  className="text-caption px-2 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--card-tint-lavender)',
                    color: 'var(--color-primary)',
                  }}
                >
                  {currentIdx ? `正在讨论第 ${currentIdx} 题` : '当前题目'}
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md transition-colors hover:opacity-80"
              style={{ color: 'var(--color-steel)' }}
              aria-label="关闭"
            >
              <X size={16} />
            </button>
          </div>

          {/* ── message list ── */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4">
            {messages.length === 0 && !isLoading ? (
              /* empty state */
              <div className="flex flex-col items-center justify-center h-full gap-4">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--card-tint-lavender)',
                    color: 'var(--color-primary)',
                  }}
                >
                  <Sparkles size={24} />
                </div>
                <p className="text-body-sm text-center" style={{ color: 'var(--color-steel)' }}>
                  针对当前题目向 AI 提问
                </p>
                <div className="flex flex-col gap-2 w-full">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => handleSuggestedPrompt(prompt)}
                      className="text-left text-caption px-3 py-2.5 rounded-lg transition-colors"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        color: 'var(--color-ink)',
                        border: '1px solid var(--color-hairline)',
                      }}
                      onMouseEnter={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--color-primary)';
                      }}
                      onMouseLeave={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--color-hairline)';
                      }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* message bubbles */
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex mb-3',
                      msg.role === 'user' ? 'justify-end' : 'justify-start',
                    )}
                  >
                    {msg.role === 'assistant' && (
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 mr-2"
                        style={{
                          backgroundColor: 'var(--card-tint-lavender)',
                          color: 'var(--color-primary)',
                        }}
                      >
                        <Sparkles size={14} />
                      </div>
                    )}
                    <div
                      className={cn(
                        'max-w-[85%] px-3.5 py-2.5 text-body-sm leading-relaxed',
                        msg.role === 'user'
                          ? 'rounded-2xl rounded-tr-sm'
                          : 'rounded-2xl rounded-tl-sm',
                      )}
                      style={
                        msg.role === 'user'
                          ? {
                              backgroundColor: 'var(--color-primary)',
                              color: 'var(--color-on-dark)',
                            }
                          : {
                              backgroundColor: 'var(--color-surface)',
                              color: 'var(--color-ink)',
                              border: '1px solid var(--color-hairline)',
                            }
                      }
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdown(msg.content),
                      }}
                    />
                  </div>
                ))}
                {isLoading && <TypingIndicator />}
              </>
            )}
          </div>

          {/* ── input area ── */}
          <div
            className="shrink-0 px-4 py-3"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div
              className="flex items-end gap-2 rounded-xl px-3 py-2"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
              }}
            >
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="输入你的问题..."
                rows={1}
                disabled={isLoading}
                className="flex-1 resize-none bg-transparent text-body-sm outline-none placeholder:text-gray-400 disabled:opacity-50"
                style={{
                  color: 'var(--color-ink)',
                  maxHeight: '80px',
                }}
              />
              <button
                onClick={() => sendMessage(input)}
                disabled={isLoading || !input.trim()}
                className={cn(
                  'p-2 rounded-lg transition-all shrink-0',
                  input.trim() && !isLoading
                    ? 'hover:opacity-80 active:scale-95'
                    : 'opacity-30 cursor-not-allowed',
                )}
                style={{
                  backgroundColor: input.trim() && !isLoading ? 'var(--color-primary)' : 'transparent',
                  color: input.trim() && !isLoading ? 'var(--color-on-dark)' : 'var(--color-steel)',
                }}
                aria-label="发送"
              >
                <Send size={16} />
              </button>
            </div>
            <p className="text-micro mt-1.5 text-center" style={{ color: 'var(--color-steel)' }}>
              Enter 发送 · Shift+Enter 换行
            </p>
          </div>
        </div>
      </>
    );
  },
);
