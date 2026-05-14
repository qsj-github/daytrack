import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Sparkles, CheckCircle, AlertTriangle, FileText, Save, Loader2, PenTool } from 'lucide-react';
import { useWrongNoteStore } from '../store/useWrongNoteStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { usePageStore } from '../store/usePageStore';
import { SUBJECTS } from '../data/knowledgeBase';
import { getQuestionById } from '../data/questions';
import { summarizeWrongNotes, type WrongNoteInput } from '../services/ai';
import { NoteOrganizer } from '../components/NoteOrganizer';
import toast from 'react-hot-toast';

export function WrongNoteSummaryPage() {
  const navigate = useNavigate();
  const { records, isLoading, fetchRecords } = useWrongNoteStore();
  const { settings, fetchSettings } = useSettingsStore();
  const { addPage, savePageContent } = usePageStore();

  const [filterSubject, setFilterSubject] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedBlocks, setGeneratedBlocks] = useState<object[] | null>(null);
  const [generatedTitle, setGeneratedTitle] = useState('');
  const [activeTab, setActiveTab] = useState<'summary' | 'organizer'>('summary');

  useEffect(() => {
    fetchRecords();
    fetchSettings();
  }, [fetchRecords, fetchSettings]);

  const wrongRecords = useMemo(() => {
    return filterSubject ? records.filter(r => r.subject === filterSubject) : records;
  }, [records, filterSubject]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === wrongRecords.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(wrongRecords.map(r => r.id)));
    }
  };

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

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate('/practice')} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
          <ChevronLeft size={18} />
        </button>
        <div>
          <h2 className="text-h3" style={{ color: 'var(--color-ink)' }}>错题基因分析</h2>
          <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>AI 诊断知识漏洞 · 智能整理归纳</p>
        </div>
      </div>

      <div className="flex gap-0.5 p-0.5 rounded-md" style={{ backgroundColor: 'var(--color-surface)' }}>
        <button
          onClick={() => setActiveTab('summary')}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-sm text-caption-bold transition-all"
          style={{
            backgroundColor: activeTab === 'summary' ? 'var(--color-canvas)' : 'transparent',
            color: activeTab === 'summary' ? 'var(--color-ink)' : 'var(--color-steel)',
            boxShadow: activeTab === 'summary' ? 'var(--shadow-card)' : 'none',
          }}
        >
          <Sparkles size={14} /> 错题总结
        </button>
        <button
          onClick={() => setActiveTab('organizer')}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-sm text-caption-bold transition-all"
          style={{
            backgroundColor: activeTab === 'organizer' ? 'var(--color-canvas)' : 'transparent',
            color: activeTab === 'organizer' ? 'var(--color-ink)' : 'var(--color-steel)',
            boxShadow: activeTab === 'organizer' ? 'var(--shadow-card)' : 'none',
          }}
        >
          <PenTool size={14} /> 笔记整理
        </button>
      </div>

      {activeTab === 'organizer' && (
        <div className="card-feature">
          <NoteOrganizer />
        </div>
      )}

      {activeTab === 'summary' && (
      <>
      {/* 科目筛选 */}
      <div className="flex gap-1.5 flex-wrap">
        <button
          onClick={() => { setFilterSubject(''); setSelectedIds(new Set()); }}
          className="pill-tab"
          style={!filterSubject ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' } : undefined}
        >
          全部
        </button>
        {SUBJECTS.map(s => (
          <button
            key={s.id}
            onClick={() => { setFilterSubject(s.id); setSelectedIds(new Set()); }}
            className="pill-tab"
            style={filterSubject === s.id ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' } : undefined}
          >
            {s.name}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16" style={{ color: 'var(--color-steel)' }}>
          <p className="text-body-sm">加载中...</p>
        </div>
      ) : wrongRecords.length === 0 ? (
        <div className="card-feature flex flex-col items-center justify-center py-16">
          <CheckCircle size={40} className="mb-3 opacity-30" style={{ color: 'var(--color-success)' }} />
          <p className="text-body-sm-medium" style={{ color: 'var(--color-slate)' }}>暂无错题</p>
          <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>继续刷题，错题会自动记录在这里</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <button
              onClick={toggleAll}
              className="text-caption"
              style={{ color: 'var(--color-primary)' }}
            >
              {selectedIds.size === wrongRecords.length ? '取消全选' : '全选'}
            </button>
            <div className="flex items-center gap-3">
              <span className="text-caption" style={{ color: 'var(--color-steel)' }}>已选 {selectedIds.size} / {wrongRecords.length}</span>
              <button
                onClick={handleGenerate}
                disabled={selectedIds.size === 0 || isGenerating}
                className="btn-primary"
              >
                {isGenerating ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )}
                {isGenerating ? '生成中...' : 'AI 生成总结'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {wrongRecords.map(record => (
              <div
                key={record.id}
                onClick={() => toggleSelect(record.id)}
                className="card-base cursor-pointer"
                style={{
                  padding: '16px',
                  borderColor: selectedIds.has(record.id) ? 'var(--color-primary)' : undefined,
                  borderWidth: selectedIds.has(record.id) ? '2px' : undefined,
                  backgroundColor: selectedIds.has(record.id) ? 'var(--card-tint-lavender)' : undefined,
                }}
              >
                <div className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-sm border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-all"
                    style={{
                      borderColor: selectedIds.has(record.id) ? 'var(--color-primary)' : 'var(--color-hairline-strong)',
                      backgroundColor: selectedIds.has(record.id) ? 'var(--color-primary)' : 'transparent',
                    }}
                  >
                    {selectedIds.has(record.id) && (
                      <CheckCircle size={12} className="text-white" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <AlertTriangle size={12} style={{ color: 'var(--color-error)' }} />
                      <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{record.sourceLabel || record.subject}</span>
                    </div>
                    <p className="text-body-sm truncate" style={{ color: 'var(--color-charcoal)' }}>
                      {(() => {
                        const q = getQuestionById(record.questionId);
                        return q?.question || `题目 ID: ${record.questionId}`;
                      })()}
                    </p>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-caption" style={{ color: 'var(--color-steel)' }}>你的: <span style={{ color: 'var(--color-error)' }}>{record.userAnswer}</span></span>
                      <span className="text-caption" style={{ color: 'var(--color-steel)' }}>正确: <span style={{ color: 'var(--color-success)' }}>{record.correctAnswer}</span></span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {generatedBlocks && (
            <div className="card-feature space-y-4" style={{ borderColor: 'var(--color-primary)', borderWidth: '2px' }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                  <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>{generatedTitle}</h3>
                </div>
                <button
                  onClick={handleSave}
                  className="btn-primary"
                >
                  <Save size={14} />
                  保存为笔记
                </button>
              </div>
              <div className="space-y-2">
                {generatedBlocks.map((block, i) => {
                  const b = block as { type: string; content?: { text: string }[]; props?: { level?: number } };
                  const text = b.content?.map(c => c.text).join('') || '';
                  if (b.type === 'heading') {
                    const level = b.props?.level || 2;
                    if (level === 1) return <h1 key={i} className="text-h4" style={{ color: 'var(--color-ink)' }}>{text}</h1>;
                    return <h3 key={i} className="text-body-md-medium mt-3" style={{ color: 'var(--color-ink)' }}>{text}</h3>;
                  }
                  if (b.type === 'bulletListItem') {
                    return <li key={i} className="text-body-sm ml-4" style={{ color: 'var(--color-charcoal)' }}>{text}</li>;
                  }
                  return <p key={i} className="text-body-sm" style={{ color: 'var(--color-charcoal)' }}>{text}</p>;
                })}
              </div>
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
