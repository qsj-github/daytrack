import React, { useState, useCallback } from 'react';
import { MessageCircle, Send, Loader2, BookOpen } from 'lucide-react';
import { cn } from '@/utils/cn';

interface KnowledgeQAPanelProps {
  subject?: string;
  onAsk?: (question: string) => Promise<{ answer: string; sources: string[] }>;
  className?: string;
}

export const KnowledgeQAPanel: React.FC<KnowledgeQAPanelProps> = ({
  subject,
  onAsk,
  className,
}) => {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; sources: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(async () => {
    if (!question.trim() || !onAsk) return;
    setLoading(true);
    setError(null);
    try {
      const result = await onAsk(question);
      setAnswer({ text: result.answer, sources: result.sources });
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setLoading(false);
    }
  }, [question, onAsk]);

  return (
    <div className={cn('bg-white dark:bg-gray-800 rounded-lg shadow-md p-4', className)}>
      <div className="flex items-center gap-2 mb-4">
        <MessageCircle className="w-5 h-5 text-blue-500" />
        <h3 className="font-medium">知识问答</h3>
      </div>
      <div className="flex gap-2 mb-4">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          placeholder={subject ? `询问${subject}相关问题...` : '输入你的问题...'}
          className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700"
          disabled={loading}
        />
        <button
          onClick={handleSubmit}
          disabled={!question.trim() || loading}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>
      {error && (
        <div className="text-red-500 text-sm mb-4 p-3 bg-red-50 dark:bg-red-900/20 rounded-md">
          {error}
        </div>
      )}
      {answer && (
        <div className="bg-gray-50 dark:bg-gray-700 rounded-md p-4">
          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{answer.text}</p>
          {answer.sources.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-600">
              <div className="flex items-center gap-1 text-xs text-gray-500">
                <BookOpen className="w-3 h-3" />
                <span>参考来源：</span>
              </div>
              <ul className="mt-1 space-y-1">
                {answer.sources.map((source, idx) => (
                  <li key={idx} className="text-xs text-gray-500 pl-4">• {source}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
