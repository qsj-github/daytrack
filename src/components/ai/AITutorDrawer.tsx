import { useState, useRef, useEffect, useCallback, memo } from 'react';
import { MessageCircle, X, Send, Sparkles, BookOpen, PanelRightClose } from 'lucide-react';
import { cn } from '@/utils/cn';
import katex from 'katex';
import {
  streamExplain,
  ragExplain,
  streamChat,
  ragChat,
  QuotaError,
  type RAGSource,
  type ExplainQuestion,
} from '@/services/rag/streamService';
import type { PracticeQuestion } from '@/types';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';
import { KNOWLEDGE_TREES } from '@/data/knowledge';
import { mapWithRAG } from '@/services/ragKnowledgeMapper';
import { ragService } from '@/services/rag/ragService';

/**
 * 将知识图谱节点 id 解析为可读 label。
 * 遍历所有科目的知识树查找；解析不到（如教材节点 id）时降级返回原 id。
 */
// eslint-disable-next-line react-refresh/only-export-components -- 纯函数导出便于单测，与组件 HMR 无关
export const resolveKnowledgePointLabel = (nodeId: string): string => {
  for (const tree of Object.values(KNOWLEDGE_TREES)) {
    const node = tree.find((n) => n.id === nodeId);
    if (node) return node.label;
  }
  return nodeId;
};

// ────────────────────────── props ──────────────────────────

export type TutorContext =
  | {
      type: 'question';
      question: PracticeQuestion;
      userAnswer?: string;
      chapter?: string;
      subject?: string;
    }
  | { type: 'chapter'; subject: string; nodeId: string };

interface AITutorDrawerProps {
  context: TutorContext | null;
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
  variant?: 'floating' | 'inline';
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

// ────────────────────────── 类型 ──────────────────────────

/** 对话消息（扩展 sources 字段用于展示 RAG 来源） */
interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: RAGSource[];
  knowledgePoints?: { nodeId: string; label: string }[];
  timestamp: number;
}

// ────────────────────────── helpers ──────────────────────────

/** KaTeX 渲染，失败时回退为原文 */
function renderKatex(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    return displayMode ? `$$${latex}$$` : `$${latex}$`;
  }
}

/** Minimal markdown → HTML (math, bold, inline code, code blocks, line breaks) */
function renderMarkdown(text: string): string {
  const stash: string[] = [];
  const stashHtml = (html: string) => {
    stash.push(html);
    return `%%STASH_${stash.length - 1}%%`;
  };

  // 1. 先保护代码块/行内代码（其中的 $ 不参与公式提取），内容做 HTML 转义
  let html = text.replace(
    /```(\w*)\n?([\s\S]*?)```/g,
    (_m, lang: string, code: string) => {
      const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return stashHtml(
        `<pre class="rounded-lg p-3 text-xs overflow-x-auto my-2" style="background:var(--color-surface);color:var(--color-ink);border:1px solid var(--color-hairline)">${lang ? `<div class="text-[10px] uppercase tracking-wider opacity-60 mb-1">${lang}</div>` : ''}<code>${escaped}</code></pre>`,
      );
    },
  );
  html = html.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return stashHtml(
      `<code class="px-1 py-0.5 rounded text-xs" style="background:var(--color-surface);color:var(--color-primary)">${escaped}</code>`,
    );
  });

  // 2. 提取公式为占位符（在 HTML 转义前，避免 KaTeX 源码中的 < > & 被转义破坏）
  html = html.replace(/\$\$([\s\S]*?)\$\$|\$([^\n$]*?)\$/g, (_m, dd?: string, inline?: string) => {
    const latex = (dd ?? inline ?? '').trim();
    if (!latex) return _m;
    return stashHtml(renderKatex(latex, dd !== undefined));
  });

  // 3. HTML 实体转义 — 防止 XSS（必须在所有 markdown 转换之前）
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  // bold **...**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // line breaks
  html = html.replace(/\n/g, '<br/>');

  // 4. 还原代码与公式（用函数形式替换，避免替换串中的 $ 触发展开语义）
  html = html.replace(/%%STASH_(\d+)%%/g, (_m, i: string) => stash[Number(i)] ?? _m);
  return html;
}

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

const QUESTION_PROMPTS = ['分步带我解这道题', '这道题的考点是什么', '我不懂为什么选这个'];
const CHAPTER_PROMPTS = ['用简单的话讲清本节概念', '本节的重难点是什么', '给我一个例子'];

/**
 * 构建传入 streamExplain 的 ExplainQuestion
 * - 首次提问：text = 原题 + 用户问题
 * - 后续追问：text = 原题 + 最近 3 轮历史 + 当前追问
 */
function buildExplainQuestion(
  q: PracticeQuestion,
  chapter: string | undefined,
  userInput: string,
  history: AIChatMessage[],
): ExplainQuestion {
  const parts: string[] = [];

  // 原题内容
  parts.push(`[题目]\n${q.question}`);
  if (chapter || q.chapter) {
    parts.push(`[章节]\n${chapter || q.chapter}`);
  }

  // 最近 3 轮对话历史（6 条消息）
  const recentHistory = history.slice(-6);
  if (recentHistory.length > 0) {
    const historyText = recentHistory
      .map((m) => `${m.role === 'user' ? '用户' : 'AI'}：${m.content}`)
      .join('\n');
    parts.push(`[历史对话]\n${historyText}`);
  }

  // 当前用户输入
  parts.push(`[当前问题]\n${userInput}`);

  return {
    text: parts.join('\n\n'),
  };
}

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

/** RAG 来源展示 */
const SourceList: React.FC<{ sources: RAGSource[] }> = ({ sources }) => {
  if (!sources || sources.length === 0) return null;
  return (
    <div
      className="mt-2 pt-2"
      style={{ borderTop: '1px solid var(--color-hairline)' }}
    >
      <div className="flex items-center gap-1 text-micro" style={{ color: 'var(--color-steel)' }}>
        <BookOpen className="w-3 h-3" />
        <span>参考来源：</span>
      </div>
      <ul className="mt-1 space-y-0.5">
        {sources.map((source, idx) => (
          <li key={idx} className="text-micro pl-4" style={{ color: 'var(--color-steel)' }}>
            • {source.text.length > 100 ? `${source.text.slice(0, 100)}...` : source.text}
            {source.metadata?.chapter ? `（${source.metadata.chapter}）` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
};

// ────────────────────────── main component ──────────────────────────

export const AITutorDrawer = memo<AITutorDrawerProps>(
  ({
    context,
    isOpen,
    onClose,
    onToggle,
    variant = 'floating',
    collapsed = false,
    onToggleCollapse,
  }) => {
    const [messages, setMessages] = useState<AIChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);

    const navigate = useNavigate();

    const q = context?.type === 'question' ? context.question : null;
    const subject = context?.type === 'question' ? context.subject : context?.type === 'chapter' ? context.subject : undefined;
    const contextKey = context?.type === 'question' ? context.question.id : context?.type === 'chapter' ? context.nodeId : null;

    const listRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    // 流式累加 ref —— 避免 token 高频更新导致性能问题
    const streamingRef = useRef<string>('');
    const rafRef = useRef<number | null>(null);
    // 当前流式请求的 AbortController —— 切题/卸载时 abort，避免后台残留请求
    const abortRef = useRef<AbortController | null>(null);
    // 降级兜底序号守卫：章节切换/清空消息时递增，迟到的 ragChat 兜底结果按过期丢弃
    const fallbackSeqRef = useRef(0);

    // messages ref — 避免 sendMessage 闭包过期
    const messagesRef = useRef(messages);
    messagesRef.current = messages;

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

    // mark first open for pulse hint
    useEffect(() => {
      if (isOpen && !hasOpened) setHasOpened(true);
    }, [isOpen, hasOpened]);

    // clear messages when question changes — 同时 abort 上一次流式请求
    useEffect(() => {
      abortRef.current?.abort();
      abortRef.current = null;
      setMessages([]);
      setInput('');
      streamingRef.current = '';
      fallbackSeqRef.current += 1;
    }, [contextKey]);

    // 卸载时 abort 残留请求 + 清理 requestAnimationFrame
    useEffect(() => {
      return () => {
        abortRef.current?.abort();
        abortRef.current = null;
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
        // 在调度前捕获快照，避免回调读取稍后被清空的 streamingRef
        const snapshot = streamingRef.current;
        rafRef.current = requestAnimationFrame(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: snapshot } : m)),
          );
        });
      },
      [],
    );

    const sendMessage = useCallback(
      async (text: string) => {
        const trimmed = text.trim();
        if (!trimmed || isLoading || !context) return;

        const userMsg: AIChatMessage = {
          id: generateId(),
          role: 'user',
          content: trimmed,
          timestamp: Date.now(),
        };

        // 占位的 assistant 消息（流式填充）
        const assistantId = generateId();
        const assistantMsg: AIChatMessage = {
          id: assistantId,
          role: 'assistant',
          content: '',
          timestamp: Date.now(),
        };

        setMessages((prev) => [...prev, userMsg, assistantMsg]);
        setInput('');
        setIsLoading(true);
        streamingRef.current = '';

        // 创建本次请求的 AbortController，切题/卸载时会 abort
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        // chapter 型：直接走流式问答（streamChat）+ 降级 ragChat，不做考点定位、不复用 explainQuestion
        if (context?.type === 'chapter') {
          const seq = fallbackSeqRef.current;
          const isStale = () => fallbackSeqRef.current !== seq;
          const history = messagesRef.current
            .slice(-3)
            .map((m) => ({ role: m.role, content: m.content }));

          let chapterSucceeded = false;
          try {
            await streamChat(
              trimmed,
              context.subject,
              history,
              {
                onToken: (token: string) => {
                  streamingRef.current += token;
                  flushStreaming(assistantId);
                },
                onDone: (sources: RAGSource[]) => {
                  chapterSucceeded = true;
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
              },
              controller.signal,
            );
          } catch (streamErr) {
            // 切题/卸载主动 abort —— 静默退出，不降级、不报错
            if (controller.signal.aborted) {
              return;
            }
            // 429 额度超限 —— 直接展示友好提示，不降级
            if (isQuotaError(streamErr)) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: quotaErrorMessage(streamErr) } : m,
                ),
              );
            } else if (!chapterSucceeded) {
              try {
                const result = await ragChat(trimmed, context.subject, history);
                if (isStale()) return; // 章节已切换/消息已清空：丢弃迟到的兜底结果
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: result.answer, sources: result.sources }
                      : m,
                  ),
                );
              } catch (fallbackErr) {
                if (isStale()) return; // 过期则静默放弃，不触碰新请求的 messages
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: `请求失败：${fallbackErr instanceof Error ? fallbackErr.message : '未知错误'}` }
                      : m,
                  ),
                );
              }
            }
          } finally {
            setIsLoading(false);
            if (rafRef.current !== null) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            streamingRef.current = '';
          }
          return;
        }

        // question 型（guard 已排除 null context，此处 q 必然非空，仍加空值保护收窄类型）
        if (!q) return;

        // 构建 ExplainQuestion（包含原题 + 最近 3 轮历史 + 当前问题）
        const explainQuestion = buildExplainQuestion(
          q,
          context.chapter,
          trimmed,
          messagesRef.current,
        );

        // 并行解析考点（非阻塞）：完成后回填到已插入的 assistant 占位消息上
        void mapWithRAG(q, ragService)
          .then((m) => {
            const kps = m.knowledgePoints
              .filter((k) => k.nodeId)
              .slice(0, 3)
              .map((k) => ({ nodeId: k.nodeId, label: resolveKnowledgePointLabel(k.nodeId) }));
            if (kps.length === 0) return;
            setMessages((prev) =>
              prev.map((x) => (x.id === assistantId ? { ...x, knowledgePoints: kps } : x)),
            );
          })
          .catch(() => undefined);

        let streamSucceeded = false;

        try {
          await streamExplain(explainQuestion, subject, {
            onToken: (token: string) => {
              streamingRef.current += token;
              flushStreaming(assistantId);
            },
            onDone: (sources: RAGSource[]) => {
              streamSucceeded = true;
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
          }, controller.signal);
        } catch (streamErr) {
          // 切题/卸载主动 abort —— 静默退出，不降级、不报错
          if (controller.signal.aborted) {
            return;
          }
          // 429 额度超限 —— 直接展示友好提示，不降级
          if (isQuotaError(streamErr)) {
            const quotaMsg = quotaErrorMessage(streamErr);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: quotaMsg } : m,
              ),
            );
            return;
          }

          // 流式失败 —— 降级为非流式 ragExplain
          if (!streamSucceeded) {
            try {
              const result = await ragExplain(explainQuestion, subject);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: result.answer, sources: result.sources }
                    : m,
                ),
              );
            } catch (fallbackErr) {
              if (isQuotaError(fallbackErr)) {
                const quotaMsg = quotaErrorMessage(fallbackErr);
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, content: quotaMsg } : m)),
                );
              } else {
                const errMsg = fallbackErr instanceof Error ? fallbackErr.message : '未知错误';
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, content: `请求失败：${errMsg}` } : m,
                  ),
                );
              }
            }
          }
        } finally {
          setIsLoading(false);
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          streamingRef.current = '';
        }
      },
      [context, q, subject, isLoading, flushStreaming],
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

    const currentIdx = q
      ? parseInt(q.id.split('-').pop() || '0', 10) + 1
      : null;

    // ── 可复用渲染：消息列表 + 输入栏（floating 与 inline 两态共用） ──

    const renderMessageList = () => (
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
              {(context?.type === 'chapter' ? CHAPTER_PROMPTS : QUESTION_PROMPTS).map((prompt) => (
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
                >
                  <div
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(msg.content),
                    }}
                  />
                  {/* 流式光标 */}
                  {isLoading &&
                    msg.role === 'assistant' &&
                    msg.id === messages[messages.length - 1]?.id &&
                    msg.content !== '' && (
                      <span
                        className="inline-block w-1.5 h-3.5 ml-0.5 animate-pulse align-middle"
                        style={{ backgroundColor: 'var(--color-steel)' }}
                      />
                    )}
                  {msg.role === 'assistant' && msg.knowledgePoints && msg.knowledgePoints.length > 0 && (
                    <div
                      className="mt-2 pt-2 flex flex-wrap gap-1.5"
                      style={{ borderTop: '1px solid var(--color-hairline)' }}
                    >
                      {msg.knowledgePoints.map((kp) => (
                        <button
                          key={kp.nodeId}
                          onClick={() => navigate(`${ROUTES.KNOWLEDGE}?focus=${kp.nodeId}`)}
                          className="text-micro px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: 'var(--card-tint-lavender)',
                            color: 'var(--color-primary)',
                          }}
                        >
                          考点 · {kp.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                    <SourceList sources={msg.sources} />
                  )}
                </div>
              </div>
            ))}
            {isLoading && <TypingIndicator />}
          </>
        )}
      </div>
    );

    const renderInputArea = () => (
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
    );

    // ── inline 侧栏形态（替代 ChapterQADrawer）：折叠时竖条按钮，展开时右侧栏 ──
    if (variant === 'inline') {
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
          {renderMessageList()}
          {renderInputArea()}
        </div>
      );
    }

    return (
      <>
        {/* ── floating trigger button ── */}
        <button
          onClick={onToggle}
          className={cn(
            'fixed bottom-6 right-6 flex items-center gap-2 rounded-full',
            'shadow-lg transition-all duration-200 hover:scale-105 active:scale-95',
            'z-50 px-4 h-12',
            'border border-white/20',
            isOpen && 'opacity-0 pointer-events-none scale-75',
          )}
          style={{
            backgroundColor: 'var(--color-primary)',
            color: 'var(--color-on-dark)',
          }}
          aria-label="打开 AI 辅导"
        >
          <Sparkles size={18} />
          <span className="text-body-sm-bold">AI 辅导</span>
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
              {context?.type === 'question' && (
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
              {context?.type === 'chapter' && (
                <span
                  className="text-caption px-2 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--card-tint-lavender)',
                    color: 'var(--color-primary)',
                  }}
                >
                  本节问答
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

          {/* ── message list + input area（复用 inline/floating 共享渲染） ── */}
          {renderMessageList()}
          {renderInputArea()}
        </div>
      </>
    );
  },
);
