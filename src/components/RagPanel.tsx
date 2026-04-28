import { useState, useRef, useEffect, type KeyboardEvent } from 'react';
import { Send, Loader2, Trash2, MessageSquare, BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { useRagStore } from '../store/useRagStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { cn } from '../utils/cn';

interface RagPanelProps {
  initialContext?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export function RagPanel({ initialContext, collapsible = false, defaultCollapsed = false }: RagPanelProps) {
  const { messages, isStreaming, sendMessage, clearHistory } = useRagStore();
  const settings = useSettingsStore((s) => s.settings);

  const [input, setInput] = useState(initialContext || '');
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialContext) setInput(initialContext);
  }, [initialContext]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || !settings?.aiApiKey) return;
    setInput('');
    await sendMessage(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className={cn(
      "flex flex-col bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden",
      collapsed && "border-b-0 rounded-b-none"
    )}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-primary-500" />
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">AI 智能问答</span>
          {messages.length > 0 && (
            <span className="text-xs text-gray-400 dark:text-gray-500">({messages.length})</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              onClick={clearHistory}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-500 transition-colors"
              title="清空对话"
            >
              <Trash2 size={12} />
              清空
            </button>
          )}
          {collapsible && (
            <button
              onClick={() => setCollapsed(!collapsed)}
              className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              title={collapsed ? "展开" : "收起"}
            >
              {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="flex-1 overflow-y-auto max-h-80 p-4 space-y-3">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                <MessageSquare size={32} className="mb-2 opacity-50" />
                <p className="text-sm">输入问题，AI 将基于已导入的教材内容回答</p>
                <p className="text-xs mt-1">支持 Ctrl+Enter 快捷发送</p>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-primary-600 text-white rounded-br-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-md'
                  }`}
                >
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  {msg.sources.length > 0 && msg.role === 'assistant' && (
                    <div className="mt-2 pt-2 border-t border-gray-200/30 dark:border-gray-700/30">
                      <p className="text-xs font-bold opacity-60 mb-1 flex items-center gap-1">
                        <BookOpen size={10} />
                        参考来源
                      </p>
                      {msg.sources.map((src, idx) => (
                        <p
                          key={idx}
                          className="text-xs opacity-60 truncate hover:opacity-100 transition-opacity cursor-pointer"
                          title={`相关度：${(src.relevance * 100).toFixed(1)}%`}
                        >
                          📎 {src.title}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-gray-100 dark:border-gray-800 p-3">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={settings?.aiApiKey ? '输入你的问题...' : '请先在设置中配置 AI API Key'}
                disabled={isStreaming || !settings?.aiApiKey}
                className="flex-1 px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              />
              <button
                onClick={handleSend}
                disabled={isStreaming || !input.trim() || !settings?.aiApiKey}
                className="p-2.5 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-xl transition-all hover:scale-100 disabled:scale-100 disabled:cursor-not-allowed"
              >
                {isStreaming ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Send size={18} />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
