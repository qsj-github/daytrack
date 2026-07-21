import React, { useState } from 'react';
import { FileText, Brain, Zap, ChevronRight, Inbox, Play, ArrowLeft } from 'lucide-react';
import { useWrongNoteStore } from '../../store/useWrongNoteStore';
import type { PracticeRecord } from '../../types';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';

interface WrongNoteReviewEntryProps {
  onStartReview: (records: PracticeRecord[]) => void;
}

type TabKey = 'smart' | 'paper' | 'knowledge';

const TABS: { key: TabKey; label: string; icon: typeof Zap }[] = [
  { key: 'smart', label: '智能复习', icon: Zap },
  { key: 'paper', label: '按试卷', icon: FileText },
  { key: 'knowledge', label: '按知识点', icon: Brain },
];

export default function WrongNoteReviewEntry({ onStartReview }: WrongNoteReviewEntryProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabKey>('smart');

  const getWrongNotesByPaper = useWrongNoteStore((s) => s.getWrongNotesByPaper);
  const getWrongNotesByKnowledgePoint = useWrongNoteStore((s) => s.getWrongNotesByKnowledgePoint);
  const getTodayReviewQueue = useWrongNoteStore((s) => s.getTodayReviewQueue);

  const byPaper = getWrongNotesByPaper();
  const byKP = getWrongNotesByKnowledgePoint();
  const smartQueue = getTodayReviewQueue();

  return (
    <div className="card-base p-5 mt-4" style={{ border: '2px solid var(--color-primary)', boxShadow: '0 8px 32px rgba(124, 58, 237, 0.1)' }}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Play size={18} className="text-[var(--color-primary)]" />
          <span className="text-base font-bold" style={{ color: 'var(--color-ink)' }}>开始复习</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: 'var(--color-primary)', color: '#FFF' }}>核心功能</span>
        </div>
        <button
          onClick={() => navigate(ROUTES.DASHBOARD)}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-caption transition-colors hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-steel)' }}
        >
          <ArrowLeft size={12} />
          返回
        </button>
      </div>

      {/* Tab 切换 - 分段式 */}
      <div className="flex gap-1 mb-4 p-1 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          const isSmart = tab.key === 'smart';
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={
                'flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-caption-medium rounded-md transition-all ' +
                (isActive
                  ? isSmart
                    ? 'text-white font-semibold shadow-md'
                    : 'font-semibold shadow-sm'
                  : 'transition-colors')
              }
              style={{
                backgroundColor: isActive ? (isSmart ? 'var(--color-primary)' : 'var(--color-canvas)') : 'transparent',
                color: isActive ? (isSmart ? '#FFF' : 'var(--color-ink)') : 'var(--color-steel)',
                fontWeight: isActive ? 600 : 400,
              }}
            >
              <Icon size={13} />
              {tab.label}
              {isSmart && smartQueue.length > 0 && (
                <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ backgroundColor: isActive ? 'rgba(255,255,255,0.25)' : 'var(--color-primary)', color: isActive ? '#FFF' : '#FFF' }}>
                  {smartQueue.length}
                </span>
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
    <div className="flex flex-col items-center py-4">
      <div className="flex items-center gap-4 w-full p-4 rounded-xl mb-4" style={{ background: 'linear-gradient(135deg, rgba(124,58,237,0.08), rgba(168,85,247,0.04))' }}>
        <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(135deg, var(--color-primary), #a855f7)' }}>
          <Zap size={24} className="text-white" />
        </div>
        <div className="flex-1">
          <div className="text-h3 font-bold" style={{ color: 'var(--color-ink)' }}>
            {queue.length} 道待复习
          </div>
          <div className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>
            根据记忆曲线智能推送，高效巩固
          </div>
        </div>
      </div>
      {queue.length > 0 ? (
        <button
          onClick={() => onStartReview(queue)}
          className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-body-sm-bold transition-all hover:scale-[1.02] active:scale-[0.98] shadow-lg hover:shadow-xl"
          style={{ background: 'linear-gradient(135deg, var(--color-primary), #a855f7)', color: '#FFF' }}
        >
          <Play size={16} fill="currentColor" />
          立即开始复习
        </button>
      ) : (
        <div className="flex flex-col items-center gap-2 py-4">
          <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ backgroundColor: 'var(--color-emerald-50)', color: 'var(--color-emerald-600)' }}>
            <Inbox size={20} />
          </div>
          <p className="text-caption" style={{ color: 'var(--color-muted)' }}>
            暂无待复习题目，继续保持！
          </p>
        </div>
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
