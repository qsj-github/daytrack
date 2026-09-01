import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PenTool, LayoutDashboard, List,
} from 'lucide-react';
import DashboardOverviewView from '@/components/wrong-note/DashboardOverviewView';
import SearchManageView from '@/components/wrong-note/SearchManageView';
import WrongNoteReviewEntry from '@/components/wrong-note/WrongNoteReviewEntry';
import LoopHealthPanel from '@/components/wrong-note/LoopHealthPanel';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { getQuestionById } from '@/data/questions';
import { NoteOrganizer } from '@/components/NoteOrganizer';
import { db } from '@/lib/db';
import { useWrongNoteView, type WrongNoteView } from '@/hooks/useWrongNoteView';
import type { ErrorGeneTag, PracticeRecord } from '@/types';
import toast from 'react-hot-toast';

const VIEW_TABS: { key: WrongNoteView; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: '总览', icon: LayoutDashboard },
  { key: 'manage', label: '管理', icon: List },
];

export function WrongNoteSummaryPage() {
  const navigate = useNavigate();
  const { records, fetchRecords, getTodayReviewQueue } = useWrongNoteStore();
  const practiceStore = usePracticeStore();
  const { fetchSettings } = useSettingsStore();

  const [activeTab, setActiveTab] = useState<'summary' | 'organizer'>('summary');
  const [errorGenes, setErrorGenes] = useState<ErrorGeneTag[]>([]);
  const [manageFilter, setManageFilter] = useState<string | undefined>();

  useEffect(() => {
    fetchRecords();
    fetchSettings();
    db.errorGenes.toArray().then(setErrorGenes).catch(() => undefined);
  }, [fetchRecords, fetchSettings]);

  // 今日复习队列
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reviewQueue = useMemo(() => getTodayReviewQueue(), [records, getTodayReviewQueue]);

  // 视图状态机
  const viewState = useWrongNoteView(reviewQueue.length);

  // 错题基因 map
  const genesByRecordId = useMemo(() => {
    const map = new Map<string, { id: string; category: string }[]>();
    errorGenes.forEach(g => {
      const list = map.get(g.recordId) || [];
      list.push({ id: g.id, category: g.category });
      map.set(g.recordId, list);
    });
    return map;
  }, [errorGenes]);

  // 按指定错题集合进入刷题中心重做（按试卷/按知识点/智能复习/重做选中/顽固题入口共用）
  const handleStartReviewByIds = useCallback(async (records: PracticeRecord[]) => {
    if (records.length === 0) {
      toast.error('暂无错题可复习');
      return;
    }
    const first = records[0];
    if (!first) return;
    const subject = first.subject;
    const ok = await practiceStore.startWrongQuestionPracticeByIds(
      records.map(r => r.id),
      subject,
    );
    if (!ok) {
      toast.error('错题对应的题目已失效，无法复习');
      return;
    }
    navigate('/practice');
  }, [practiceStore, navigate]);

  const handleExportJSON = useCallback(() => {
    const data = records.map(r => {
      const q = getQuestionById(r.questionId);
      return {
        questionId: r.questionId,
        subject: r.subject,
        question: q?.question || '',
        correctAnswer: r.correctAnswer,
        userAnswer: r.userAnswer,
        reviewCount: r.reviewedCount,
      };
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `错题导出_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 延迟 revoke：立即吊销会导致部分浏览器（Firefox/Safari）下载中断
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast.success('导出完成');
  }, [records]);

  const handleNavigateManage = useCallback((_view: 'manage', filter?: string) => {
    viewState.setView('manage');
    setManageFilter(filter);
  }, [viewState]);

  return (
    <div style={{ background: 'var(--color-surface)', minHeight: '100vh' }}>
      <div className="max-w-[1200px] mx-auto px-6 py-6">

        {/* ── 页面标题：标题旁像素装饰 ── */}
        <div className="relative flex items-end justify-between gap-6 mb-5">
          <span className="pixel-deco pixel-deco-star" style={{ top: -4, right: 60 }} />
          <div>
            <h1 className="text-[22px] font-bold mb-1.5" style={{ color: 'var(--color-ink)' }}>
              错题本
            </h1>
            <p className="text-[13px] m-0" style={{ color: 'var(--color-muted)' }}>
              管理错题、分析错因、智能复习，针对性攻克薄弱点
            </p>
          </div>
        </div>

        {/* ── 顶部：像素 Tab + 笔记整理 ── */}
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="pixel-tab-group">
            {VIEW_TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = viewState.current === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => viewState.setView(tab.key)}
                  className={`pixel-tab flex items-center gap-1.5 ${isActive ? 'active' : ''}`}
                >
                  <Icon size={13} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setActiveTab(activeTab === 'organizer' ? 'summary' : 'organizer')}
            className={activeTab === 'organizer' ? 'pixel-btn pixel-btn-primary' : 'pixel-btn'}
          >
            <PenTool size={13} />
            {activeTab === 'organizer' ? '返回' : '笔记整理'}
          </button>
        </div>

        {/* ── 主内容区 ── */}
        {activeTab === 'organizer' ? (
          <div
            className="rounded-xl p-4"
            style={{ background: 'var(--color-canvas)', boxShadow: 'var(--shadow-card)' }}
          >
            <NoteOrganizer />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {viewState.current === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <DashboardOverviewView
                  allRecords={records}
                  genesByRecordId={genesByRecordId}
                  onNavigate={handleNavigateManage}
                  onStartRedoByIds={handleStartReviewByIds}
                  reviewQueue={reviewQueue}
                />
                <LoopHealthPanel records={records} />
                <WrongNoteReviewEntry
                  onStartReview={handleStartReviewByIds}
                />
              </motion.div>
            )}

            {viewState.current === 'manage' && (
              <motion.div
                key="manage"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <SearchManageView
                  allRecords={records}
                  genesByRecordId={genesByRecordId}
                  onStartRedoByIds={handleStartReviewByIds}
                  onExportJSON={handleExportJSON}
                  initialFilter={manageFilter}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}

      </div>
    </div>
  );
}
