import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, CheckCircle, FileText, Save, Loader2, PenTool,
  Download, Redo2, LayoutDashboard, List, Focus,
} from 'lucide-react';
import ProgressRing from '@/components/ProgressRing';
import ReviewFocusView from '@/components/wrong-note/ReviewFocusView';
import DashboardOverviewView from '@/components/wrong-note/DashboardOverviewView';
import SearchManageView from '@/components/wrong-note/SearchManageView';
import WrongNoteReviewEntry from '@/components/wrong-note/WrongNoteReviewEntry';
import { useWrongNoteStore, deriveMasteryLevel } from '@/store/useWrongNoteStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { usePageStore } from '@/store/usePageStore';
import { useMaterialStore } from '@/store/useMaterialStore';
import { getQuestionById } from '@/data/questions';
import { summarizeWrongNotes, type WrongNoteInput } from '@/services/ai';
import { NoteOrganizer } from '@/components/NoteOrganizer';
import { db } from '@/lib/db';
import { useWrongNoteView, type WrongNoteView } from '@/hooks/useWrongNoteView';
import type { ErrorGeneTag, ErrorGeneCategory, PracticeRecord } from '@/types';
import toast from 'react-hot-toast';

const VIEW_TABS: { key: WrongNoteView; label: string; icon: typeof Focus }[] = [
  { key: 'focus', label: '专注复习', icon: Focus },
  { key: 'dashboard', label: '总览', icon: LayoutDashboard },
  { key: 'manage', label: '管理', icon: List },
];

export function WrongNoteSummaryPage() {
  const navigate = useNavigate();
  const { records, plans, isLoading, fetchRecords, getTodayReviewQueue } = useWrongNoteStore();
  const practiceStore = usePracticeStore();
  const { settings, fetchSettings } = useSettingsStore();
  const { addPage, savePageContent } = usePageStore();
  const { addMaterial } = useMaterialStore();

  const [activeTab, setActiveTab] = useState<'summary' | 'organizer'>('summary');
  const [errorGenes, setErrorGenes] = useState<ErrorGeneTag[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedBlocks, setGeneratedBlocks] = useState<object[] | null>(null);
  const [generatedTitle, setGeneratedTitle] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [manageFilter, setManageFilter] = useState<string | undefined>();
  const [reviewTarget, setReviewTarget] = useState<PracticeRecord[] | null>(null);

  useEffect(() => {
    fetchRecords();
    fetchSettings();
    db.errorGenes.toArray().then(setErrorGenes).catch(() => {});
  }, [fetchRecords, fetchSettings]);

  // 今日复习队列
  const reviewQueue = useMemo(() => getTodayReviewQueue(), [records]);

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

  const handleStartRedo = useCallback(async (subject: string) => {
    if (!subject) {
      toast.error('请先选择科目');
      return;
    }
    await practiceStore.startWrongQuestionPractice(subject);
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
    a.click();
    URL.revokeObjectURL(url);
    toast.success('导出完成');
  }, [records]);

  const handleNavigateManage = useCallback((view: 'manage', filter?: string) => {
    viewState.setView('manage');
    setManageFilter(filter);
  }, [viewState]);

  const handleGenerate = async () => {
    if (!settings?.aiApiKey) {
      toast.error('请先在设置中配置 AI API Key');
      return;
    }
    if (selectedIds.size === 0) {
      toast.error('请至少选择一道错题');
      return;
    }
    setIsGenerating(true);
    try {
      const selected = records.filter(r => selectedIds.has(r.id));
      const noteInputs: WrongNoteInput[] = selected.map(r => {
        const q = getQuestionById(r.questionId);
        return {
          question: q?.question || `题目 ID: ${r.questionId}`,
          userAnswer: r.userAnswer,
          correctAnswer: r.correctAnswer,
          explanation: q?.explanation,
          subject: r.subject,
        };
      });
      const result = await summarizeWrongNotes(noteInputs, settings);
      setGeneratedBlocks(result.blocks);
      setGeneratedTitle(result.title);
      toast.success('总结生成完成');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI 生成失败');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!generatedBlocks) return;
    const id = await addPage({
      title: generatedTitle,
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    await savePageContent(id, generatedBlocks);
    toast.success('已保存为笔记');
    navigate(`/doc/${id}`);
  };

  const handleSaveToMaterials = async () => {
    if (!generatedBlocks) return;
    const pageId = await addPage({
      title: generatedTitle,
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    await savePageContent(pageId, generatedBlocks);
    const materialId = await addMaterial({
      title: generatedTitle,
      type: 'article',
      url: null,
      tags: ['错题总结'],
      difficulty: 'intermediate',
      learningPathId: null,
      order: 0,
    });
    const { updateMaterial } = useMaterialStore.getState();
    await updateMaterial(materialId, { aiNoteId: pageId });
    toast.success('已导入知识库');
    navigate(`/material/${materialId}`);
  };

  return (
    <div style={{ background: 'var(--color-surface)', minHeight: '100vh' }}>
      <div className="max-w-[1400px] mx-auto px-6 py-6">

        {/* ── 顶部：视图切换 + 状态摘要 ── */}
        <div
          className="rounded-xl p-4 mb-5 flex items-center gap-4"
          style={{ background: 'var(--color-canvas)', boxShadow: 'var(--shadow-card)' }}
        >
          {/* 视图切换 pills */}
          <div className="flex gap-1 p-0.5 rounded-lg" style={{ background: 'var(--color-surface)' }}>
            {VIEW_TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = viewState.current === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => viewState.setView(tab.key)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all"
                  style={{
                    background: isActive ? 'var(--color-canvas)' : 'transparent',
                    color: isActive ? 'var(--color-ink)' : 'var(--color-steel)',
                    boxShadow: isActive ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 分隔线 */}
          <div className="w-px h-8" style={{ background: 'var(--color-hairline)' }} />

          {/* 状态摘要 */}
          {reviewQueue.length > 0 && viewState.current !== 'focus' && (
            <div className="flex items-center gap-3">
              <ProgressRing completed={0} total={reviewQueue.length} size={36} strokeWidth={3} />
              <div>
                <p className="text-xs" style={{ color: 'var(--color-steel)' }}>今日待复习</p>
                <p className="text-lg font-bold" style={{ color: 'var(--color-ink)' }}>
                  {reviewQueue.length}
                  <span className="text-xs font-normal ml-1" style={{ color: 'var(--color-steel)' }}>题</span>
                </p>
              </div>
            </div>
          )}

          {/* 笔记整理 tab */}
          <div className="flex-1" />
          <button
            onClick={() => setActiveTab(activeTab === 'organizer' ? 'summary' : 'organizer')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
            style={{
              background: activeTab === 'organizer' ? 'var(--color-primary)' : 'var(--color-surface)',
              color: activeTab === 'organizer' ? '#FFF' : 'var(--color-steel)',
            }}
          >
            <PenTool size={14} />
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
            {viewState.current === 'focus' && (
              <motion.div
                key="focus"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <ReviewFocusView
                  reviewQueue={reviewTarget || reviewQueue}
                  onBackToOverview={() => viewState.setView('dashboard')}
                  onBackToSearch={() => viewState.setView('manage')}
                />
              </motion.div>
            )}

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
                  onStartRedo={handleStartRedo}
                />
                <WrongNoteReviewEntry
                  onStartReview={(records) => {
                    setReviewTarget(records);
                    viewState.setView('focus');
                  }}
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
                  onStartRedo={handleStartRedo}
                  onExportJSON={handleExportJSON}
                  initialFilter={manageFilter}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* ── AI 总结浮层 ── */}
        {generatedBlocks && (
          <div
            className="mt-4 p-4 rounded-xl"
            style={{
              background: 'var(--color-canvas)',
              boxShadow: 'var(--shadow-card)',
              border: '2px solid var(--color-primary)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                <h3 className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>{generatedTitle}</h3>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleSave}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium"
                  style={{ background: 'var(--color-primary)', color: '#FFF' }}
                >
                  <Save size={12} /> 保存为笔记
                </button>
                <button
                  onClick={handleSaveToMaterials}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium"
                  style={{ background: 'var(--color-success)', color: '#FFF' }}
                >
                  <Download size={12} /> 导入知识库
                </button>
              </div>
            </div>
            <div className="space-y-2">
              {generatedBlocks.map((block, i) => {
                const b = block as { type: string; content?: { text: string }[]; props?: { level?: number } };
                const text = b.content?.map(c => c.text).join('') || '';
                if (b.type === 'heading') {
                  const level = b.props?.level || 2;
                  if (level === 1) return <h1 key={i} className="text-lg font-bold" style={{ color: 'var(--color-ink)' }}>{text}</h1>;
                  return <h3 key={i} className="text-sm font-medium mt-3" style={{ color: 'var(--color-ink)' }}>{text}</h3>;
                }
                if (b.type === 'bulletListItem') return <li key={i} className="text-sm ml-4" style={{ color: 'var(--color-charcoal)' }}>{text}</li>;
                return <p key={i} className="text-sm" style={{ color: 'var(--color-charcoal)' }}>{text}</p>;
              })}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
