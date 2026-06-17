import React, { useState } from 'react';
import { useWrongNoteStore } from '../../store/useWrongNoteStore';
import type { PracticeRecord } from '../../types';

interface WrongNoteReviewEntryProps {
  onStartReview: (records: PracticeRecord[]) => void;
}

type TabKey = 'paper' | 'knowledge' | 'smart';

const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'paper', label: '按试卷', icon: '📄' },
  { key: 'knowledge', label: '按知识点', icon: '🧠' },
  { key: 'smart', label: '智能复习', icon: '⚡' },
];

export default function WrongNoteReviewEntry({ onStartReview }: WrongNoteReviewEntryProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('paper');

  const getWrongNotesByPaper = useWrongNoteStore((s) => s.getWrongNotesByPaper);
  const getWrongNotesByKnowledgePoint = useWrongNoteStore((s) => s.getWrongNotesByKnowledgePoint);
  const getTodayReviewQueue = useWrongNoteStore((s) => s.getTodayReviewQueue);

  const byPaper = getWrongNotesByPaper();
  const byKP = getWrongNotesByKnowledgePoint();
  const smartQueue = getTodayReviewQueue();

  return (
    <div className="flex flex-col h-full">
      {/* Tab 切换 */}
      <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl mx-4 mt-4">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab.key
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* 内容区 */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'paper' && (
          <PaperTab byPaper={byPaper} onStartReview={onStartReview} />
        )}
        {activeTab === 'knowledge' && (
          <KnowledgeTab byKP={byKP} onStartReview={onStartReview} />
        )}
        {activeTab === 'smart' && (
          <SmartTab queue={smartQueue} onStartReview={onStartReview} />
        )}
      </div>
    </div>
  );
}

function PaperTab({
  byPaper,
  onStartReview,
}: {
  byPaper: Map<string, PracticeRecord[]>;
  onStartReview: (records: PracticeRecord[]) => void;
}) {
  if (byPaper.size === 0) {
    return <EmptyState icon="📄" text="暂无试卷错题" />;
  }

  return (
    <div className="space-y-3">
      {[...byPaper.entries()].map(([paper, records]) => (
        <button
          key={paper}
          onClick={() => onStartReview(records)}
          className="w-full flex items-center justify-between p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 transition-colors text-left"
        >
          <div>
            <div className="font-medium text-gray-900 dark:text-gray-100">{paper}</div>
            <div className="text-sm text-gray-500 mt-0.5">{records.length} 道错题</div>
          </div>
          <div className="text-blue-600 dark:text-blue-400 text-sm font-medium">
            开始复习 →
          </div>
        </button>
      ))}
    </div>
  );
}

function KnowledgeTab({
  byKP,
  onStartReview,
}: {
  byKP: Map<string, PracticeRecord[]>;
  onStartReview: (records: PracticeRecord[]) => void;
}) {
  if (byKP.size === 0) {
    return <EmptyState icon="🧠" text="暂无知识点错题" />;
  }

  return (
    <div className="space-y-3">
      {[...byKP.entries()].map(([kp, records]) => (
        <button
          key={kp}
          onClick={() => onStartReview(records)}
          className="w-full flex items-center justify-between p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-purple-300 dark:hover:border-purple-700 transition-colors text-left"
        >
          <div>
            <div className="font-medium text-gray-900 dark:text-gray-100">{kp}</div>
            <div className="text-sm text-gray-500 mt-0.5">{records.length} 道错题</div>
          </div>
          <div className="text-purple-600 dark:text-purple-400 text-sm font-medium">
            专项练习 →
          </div>
        </button>
      ))}
    </div>
  );
}

function SmartTab({
  queue,
  onStartReview,
}: {
  queue: PracticeRecord[];
  onStartReview: (records: PracticeRecord[]) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="text-center py-6">
        <div className="text-5xl mb-3">⚡</div>
        <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {queue.length} 题
        </div>
        <div className="text-sm text-gray-500 mt-1">今日待复习</div>
      </div>
      {queue.length > 0 ? (
        <button
          onClick={() => onStartReview(queue)}
          className="w-full py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors"
        >
          开始智能复习
        </button>
      ) : (
        <div className="text-center text-gray-500 dark:text-gray-400 text-sm">
          🎉 暂无待复习题目，继续保持！
        </div>
      )}
    </div>
  );
}

function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-gray-400">
      <div className="text-4xl mb-2">{icon}</div>
      <div className="text-sm">{text}</div>
    </div>
  );
}
