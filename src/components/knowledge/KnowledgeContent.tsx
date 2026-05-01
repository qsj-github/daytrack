import { BookOpen, ChevronRight } from 'lucide-react';
import type { KnowledgePoint, KnowledgeTextbook } from '../../types';
import { ContentRenderer } from './ContentRenderer';
import { PracticeLinkCard } from './PracticeLinkCard';

interface KnowledgeContentProps {
  textbook: KnowledgeTextbook | null;
  selectedPoint: KnowledgePoint | null;
  chapterTitle: string | null;
  sectionTitle: string | null;
}

export function KnowledgeContent({ textbook, selectedPoint, chapterTitle, sectionTitle }: KnowledgeContentProps) {
  if (!selectedPoint || !textbook) {
    return (
      <div className="flex-1 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow flex flex-col items-center justify-center text-gray-400 p-10 text-center">
        <div className="w-20 h-20 bg-gradient-to-br from-primary-50 to-indigo-50 dark:from-primary-900/20 dark:to-indigo-900/20 rounded-3xl flex items-center justify-center mb-5 animate-pulse">
          <BookOpen size={36} className="text-primary-400" />
        </div>
        <p className="text-base font-bold text-gray-500 dark:text-gray-400">选择一个知识点开始学习</p>
        <p className="text-sm text-gray-400 mt-1">从左侧目录树中选择章节和知识点</p>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-y-auto">
      <div className="p-8 max-w-3xl mx-auto">
        <div className="flex items-center gap-1.5 text-xs text-gray-400 mb-6">
          <span className="font-bold text-gray-600 dark:text-gray-300">{textbook.title}</span>
          {chapterTitle && (
            <>
              <ChevronRight size={10} />
              <span>{chapterTitle}</span>
            </>
          )}
          {sectionTitle && (
            <>
              <ChevronRight size={10} />
              <span>{sectionTitle}</span>
            </>
          )}
          <ChevronRight size={10} />
          <span className="text-primary-500 font-bold">{selectedPoint.title}</span>
        </div>

        <h1 className="text-2xl font-black text-gray-900 dark:text-gray-100 mb-6 tracking-tight">
          {selectedPoint.title}
        </h1>

        <ContentRenderer blocks={selectedPoint.content} />

        <PracticeLinkCard
          subject={textbook.subject}
          chapterTitle={chapterTitle || ''}
          importance={selectedPoint.importance}
          suggestedCount={selectedPoint.practiceCount}
        />
      </div>
    </div>
  );
}
