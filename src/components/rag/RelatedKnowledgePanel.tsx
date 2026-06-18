import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { cn } from '@/utils/cn';

interface RelatedKnowledge {
  id: string;
  text: string;
  source: 'textbook' | 'knowledge' | 'question';
  subject?: string;
  chapter?: string;
  score: number;
}

interface RelatedKnowledgePanelProps {
  knowledge: RelatedKnowledge[];
  loading?: boolean;
  error?: string | null;
  onKnowledgeClick?: (id: string) => void;
  className?: string;
}

export const RelatedKnowledgePanel: React.FC<RelatedKnowledgePanelProps> = ({
  knowledge,
  loading = false,
  error = null,
  onKnowledgeClick,
  className,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (loading) {
    return (
      <div className={cn('bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4', className)}>
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
          <BookOpen className="w-4 h-4 animate-pulse" />
          <span className="text-sm">正在检索相关知识点...</span>
        </div>
      </div>
    );
  }

  if (error || knowledge.length === 0) {
    return null;
  }

  const displayKnowledge = expanded ? knowledge : knowledge.slice(0, 3);

  return (
    <div className={cn('bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4', className)}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
          <BookOpen className="w-4 h-4" />
          <span className="text-sm font-medium">相关知识点</span>
        </div>
        {knowledge.length > 3 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-blue-500 hover:text-blue-600 text-sm flex items-center gap-1"
          >
            {expanded ? '收起' : `展开更多 (${knowledge.length})`}
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        )}
      </div>

      <div className="space-y-2">
        {displayKnowledge.map((item) => (
          <div
            key={item.id}
            className="bg-white dark:bg-gray-800 rounded-md p-3 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => onKnowledgeClick?.(item.id)}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <p className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2">
                  {item.text}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  {item.subject && (
                    <span className="text-xs bg-blue-100 dark:bg-blue-800 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded">
                      {item.subject}
                    </span>
                  )}
                  {item.chapter && (
                    <span className="text-xs text-gray-500">
                      {item.chapter}
                    </span>
                  )}
                </div>
              </div>
              <ExternalLink className="w-3 h-3 text-gray-400 ml-2 flex-shrink-0" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
