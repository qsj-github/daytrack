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
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate(-1)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
          <ChevronLeft size={20} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">错题智能工具</h2>
          <p className="text-xs text-gray-400 mt-0.5">错题总结 · 笔记整理 · 知识归纳</p>
        </div>
      </div>

      {/* 功能标签页 */}
      <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('summary')}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-bold rounded-lg transition-all ${
            activeTab === 'summary'
              ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm'
              : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          <Sparkles size={14} /> 错题总结
        </button>
        <button
          onClick={() => setActiveTab('organizer')}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-bold rounded-lg transition-all ${
            activeTab === 'organizer'
              ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm'
              : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          <PenTool size={14} /> 笔记整理
        </button>
      </div>

      {activeTab === 'organizer' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-6">
          <NoteOrganizer />
        </div>
      )}

      {activeTab === 'summary' && (
      <>
      {/* 科目筛选 */}
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => { setFilterSubject(''); setSelectedIds(new Set()); }}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${!filterSubject ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
        >
          全部
        </button>
        {SUBJECTS.map(s => (
          <button
            key={s.id}
            onClick={() => { setFilterSubject(s.id); setSelectedIds(new Set()); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${filterSubject === s.id ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <p className="text-sm">加载中...</p>
        </div>
      ) : wrongRecords.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
          <CheckCircle size={48} className="mb-3 opacity-50" />
          <p className="text-sm font-bold">暂无错题</p>
          <p className="text-xs mt-1">继续刷题，错题会自动记录在这里</p>
        </div>
      ) : (
        <>
          {/* 操作栏 */}
          <div className="flex items-center justify-between">
            <button
              onClick={toggleAll}
              className="text-xs text-primary-600 hover:text-primary-700 font-bold"
            >
              {selectedIds.size === wrongRecords.length ? '取消全选' : '全选'}
            </button>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400">已选 {selectedIds.size} / {wrongRecords.length}</span>
              <button
                onClick={handleGenerate}
                disabled={selectedIds.size === 0 || isGenerating}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 disabled:from-gray-300 disabled:to-gray-400 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed"
              >
                {isGenerating ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Sparkles size={16} />
                )}
                {isGenerating ? '生成中...' : 'AI 生成总结'}
              </button>
            </div>
          </div>

          {/* 错题列表 */}
          <div className="space-y-2">
            {wrongRecords.map(record => (
              <div
                key={record.id}
                onClick={() => toggleSelect(record.id)}
                className={`bg-white dark:bg-gray-900 border-2 rounded-2xl p-4 cursor-pointer transition-all ${
                  selectedIds.has(record.id)
                    ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/10'
                    : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-all ${
                    selectedIds.has(record.id)
                      ? 'border-primary-500 bg-primary-500'
                      : 'border-gray-300 dark:border-gray-600'
                  }`}>
                    {selectedIds.has(record.id) && (
                      <CheckCircle size={12} className="text-white" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <AlertTriangle size={12} className="text-red-500" />
                      <span className="text-xs text-gray-400">{record.sourceLabel || record.subject}</span>
                    </div>
                    <p className="text-sm text-gray-700 dark:text-gray-300 truncate">
                      {(() => {
                        const q = getQuestionById(record.questionId);
                        return q?.question || `题目 ID: ${record.questionId}`;
                      })()}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-xs">
                      <span className="text-gray-400">你的答案: <span className="text-red-500 font-bold">{record.userAnswer}</span></span>
                      <span className="text-gray-400">正确答案: <span className="text-green-500 font-bold">{record.correctAnswer}</span></span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 生成结果预览 */}
          {generatedBlocks && (
            <div className="bg-white dark:bg-gray-900 border border-primary-200 dark:border-primary-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-primary-500" />
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">{generatedTitle}</h3>
                </div>
                <button
                  onClick={handleSave}
                  className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all"
                >
                  <Save size={16} />
                  保存为笔记
                </button>
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none">
                {generatedBlocks.map((block, i) => {
                  const b = block as { type: string; content?: { text: string }[]; props?: { level?: number } };
                  const text = b.content?.map(c => c.text).join('') || '';
                  if (b.type === 'heading') {
                    const level = b.props?.level || 2;
                    if (level === 1) return <h1 key={i} className="text-lg font-bold text-gray-900 dark:text-gray-100">{text}</h1>;
                    return <h2 key={i} className="text-base font-bold text-gray-800 dark:text-gray-200 mt-4">{text}</h2>;
                  }
                  if (b.type === 'bulletListItem') {
                    return <li key={i} className="text-sm text-gray-600 dark:text-gray-400 ml-4">{text}</li>;
                  }
                  return <p key={i} className="text-sm text-gray-600 dark:text-gray-400">{text}</p>;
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
