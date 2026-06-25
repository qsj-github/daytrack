import React, { useState } from 'react';
import { FileText, Brain, Zap, ChevronRight, Inbox } from 'lucide-react';
import { useWrongNoteStore } from '../../store/useWrongNoteStore';
import type { PracticeRecord } from '../../types';

interface WrongNoteReviewEntryProps {
  onStartReview: (records: PracticeRecord[]) => void;
}

type TabKey = 'paper' | 'knowledge' | 'smart';

const TABS: { key: TabKey; label: string; icon: typeof FileText }[] = [
  { key: 'paper', label: '按试卷', icon: FileText },
  { key: 'knowledge', label: '按知识点', icon: Brain },
  { key: 'smart', label: '智能复习', icon: Zap },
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
    <div className="card-base p-5 mt-4">
      {/* Tab 切换 - 分段式 */}
      <div className="flex gap-1 mb-4 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className="flex items-center gap-1.5 px-3 py-2 text-caption-medium transition-colors relative"
              style={{
                color: isActive ? 'var(--color-ink)' : 'var(--color-steel)',
                fontWeight: isActive ? 600 : 400,
              }}
            >
              <Icon size={13} />
              {tab.label}
              {isActive && (
                <span
                  className="absolute bottom-[-1px] left-0 right-0 h-[2px]"
                  style={{ background: 'var(--color-ink)' }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 内容区 */}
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
    return <EmptyState text="暂无试卷错题" />;
  }

  return (
    <div className="flex flex-col gap-1.5">
      {[...byPaper.entries()].map(([paper, records]) => (
        <button
          key={paper}
          onClick={() => onStartReview(records)}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md transition-colors text-left hover:bg-[var(--color-surface)] group"
        >
          <div className="min-w-0 flex-1">
            <div className="text-body-sm-medium truncate" style={{ color: 'var(--color-ink)' }}>{paper}</div>
            <div className="text-micro mt-0.5" style={{ color: 'var(--color-steel)' }}>{records.length} 道错题</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-caption" style={{ color: 'var(--color-primary)' }}>复习</span>
            <ChevronRight size={14} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-primary)' }} />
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
    return <EmptyState text="暂无知识点错题" />;
  }

  return (
    <div className="flex flex-col gap-1.5">
      {[...byKP.entries()].map(([kp, records]) => (
        <button
          key={kp}
          onClick={() => onStartReview(records)}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md transition-colors text-left hover:bg-[var(--color-surface)] group"
        >
          <div className="min-w-0 flex-1">
            <div className="text-body-sm-medium truncate" style={{ color: 'var(--color-ink)' }}>{kp}</div>
            <div className="text-micro mt-0.5" style={{ color: 'var(--color-steel)' }}>{records.length} 道错题</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-caption" style={{ color: 'var(--color-primary)' }}>练习</span>
            <ChevronRight size={14} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-primary)' }} />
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
    <div className="flex flex-col items-center py-6">
      <div className="text-h2 font-bold" style={{ color: 'var(--color-ink)', fontWeight: 700 }}>
        {queue.length}
      </div>
      <div className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>今日待复习</div>
      {queue.length > 0 ? (
        <button
          onClick={() => onStartReview(queue)}
          className="mt-4 flex items-center gap-2 px-5 py-2.5 rounded-lg text-body-sm-medium transition-colors"
          style={{ background: 'var(--color-primary)', color: '#FFF' }}
        >
          <Zap size={14} />
          开始智能复习
        </button>
      ) : (
        <p className="mt-4 text-caption" style={{ color: 'var(--color-muted)' }}>
          暂无待复习题目，继续保持
        </p>
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10">
      <Inbox size={28} style={{ color: 'var(--color-muted)', opacity: 0.5 }} />
      <p className="text-caption mt-2" style={{ color: 'var(--color-steel)' }}>{text}</p>
    </div>
  );
}
