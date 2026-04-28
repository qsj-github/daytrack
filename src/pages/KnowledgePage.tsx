import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, ChevronRight, Loader2, Upload, FileText,
  CheckCircle, Sparkles, Crown, Lock, BookMarked,
  Zap, X, Scan, Library
} from 'lucide-react';
import { useKnowledgeStore } from '../store/useKnowledgeStore';
import { useMaterialStore } from '../store/useMaterialStore';
import { useXPStore } from '../store/useXPStore';
import { useAuthStore } from '../store/useAuthStore';
import { SUBJECTS } from '../data/knowledgeBase';
import { RagPanel } from '../components/RagPanel';
import { type KnowledgeEntry } from '../types';

const LEVEL_NAMES: Record<string, { label: string; color: string }> = {
  'data-structure': { label: '数据结构', color: 'from-blue-500 to-cyan-500' },
  'operating-system': { label: '操作系统', color: 'from-purple-500 to-pink-500' },
  'computer-organization': { label: '计组原理', color: 'from-orange-500 to-red-500' },
  'computer-network': { label: '计算机网络', color: 'from-green-500 to-teal-500' },
  'circuit': { label: '电路分析', color: 'from-yellow-500 to-amber-500' },
};

function UpgradeModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 w-full max-w-md mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="relative bg-gradient-to-br from-yellow-400 via-amber-500 to-orange-600 p-8 text-center">
          <button onClick={onClose} className="absolute top-4 right-4 text-white/70 hover:text-white transition-colors">
            <X size={20} />
          </button>
          <div className="w-16 h-16 mx-auto bg-white/20 rounded-full flex items-center justify-center backdrop-blur-sm mb-4">
            <Crown size={32} className="text-white" />
          </div>
          <h2 className="text-2xl font-black text-white">升级 Pro 会员</h2>
          <p className="text-white/80 text-sm mt-1">解锁全部高级功能</p>
        </div>
        <div className="p-6 space-y-4">
          <div className="space-y-3">
            {[
              { icon: Scan, text: '自定义 PDF 扫描导入' },
              { icon: BookMarked, text: '不限教材数量' },
              { icon: Sparkles, text: '无限 AI 智能问答' },
              { icon: Zap, text: 'AI 练习题自动生成' },
            ].map((feat) => (
              <div key={feat.text} className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl">
                <div className="w-8 h-8 bg-amber-100 dark:bg-amber-900/30 rounded-lg flex items-center justify-center">
                  <feat.icon size={16} className="text-amber-600 dark:text-amber-400" />
                </div>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300">{feat.text}</span>
              </div>
            ))}
          </div>
          <div className="text-center p-4 bg-gradient-to-r from-amber-50 to-yellow-50 dark:from-amber-900/20 dark:to-yellow-900/20 rounded-2xl border border-amber-100 dark:border-amber-800">
            <p className="text-3xl font-black text-amber-600 dark:text-amber-400">
              ¥19<span className="text-sm font-bold text-amber-400">/月</span>
            </p>
            <p className="text-xs text-amber-500 mt-1">限时优惠 · 随时取消</p>
          </div>
          <button className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold rounded-xl transition-all hover:scale-[1.02] shadow-lg shadow-amber-200/50 dark:shadow-none">
            立即开通 Pro
          </button>
          <p className="text-xs text-gray-400 text-center">当前功能开发中，开通后请联系管理员激活</p>
        </div>
      </div>
    </div>
  );
}

export function KnowledgePage() {
  const {
    entries, selectedSubject, selectedEntry, isLoading,
    initialize, fetchBySubject, selectEntry, importPdfAsMaterial,
  } = useKnowledgeStore();
  const { materials, fetchMaterials, addMaterial } = useMaterialStore();
  const { profile, fetchProfile } = useXPStore();
  const currentUser = useAuthStore((s) => s.currentUser);

  const [selectedChapter, setSelectedChapter] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [customImporting, setCustomImporting] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const seedFileRef = useRef<HTMLInputElement>(null);
  const customFileRef = useRef<HTMLInputElement>(null);
  const [pendingEntryId, setPendingEntryId] = useState<string | null>(null);
  const navigate = useNavigate();

  const isPro = profile?.membership === 'pro' || currentUser?.role === 'admin';

  useEffect(() => {
    initialize();
    fetchProfile();
    fetchMaterials();
  }, [initialize, fetchProfile, fetchMaterials]);

  const handleSubjectChange = (subjectId: string) => {
    setSelectedChapter(null);
    selectEntry(null);
    fetchBySubject(subjectId);
  };

  const chapters = selectedSubject ? [...new Set(entries.map((e) => e.chapter))] : [];
  const subjectInfo = SUBJECTS.find((s) => s.id === selectedSubject);

  const isImported = (entry: KnowledgeEntry) =>
    materials.some((m) => m.tags.some((t) => entry.tags.includes(t)));

  const handleSeedImport = (entryId: string) => {
    setPendingEntryId(entryId);
    seedFileRef.current?.click();
  };

  const handleSeedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingEntryId) return;
    setImportingId(pendingEntryId);
    const materialId = await importPdfAsMaterial(pendingEntryId, file);
    await fetchMaterials();
    setImportingId(null);
    setPendingEntryId(null);
    if (seedFileRef.current) seedFileRef.current.value = '';
    if (materialId) navigate(`/material/${materialId}`);
  };

  const handleCustomImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isPro) { setShowUpgrade(true); return; }
    setCustomImporting(true);
    const arrayBuffer = await file.arrayBuffer();
    await addMaterial({
      title: file.name.replace('.pdf', ''),
      type: 'pdf',
      url: null,
      pdfData: arrayBuffer,
      tags: ['custom'],
      difficulty: 'intermediate',
      learningPathId: null,
      order: 0,
    });
    await fetchMaterials();
    setCustomImporting(false);
    if (customFileRef.current) customFileRef.current.value = '';
    navigate('/materials');
  };

  const subjectGradient = selectedSubject
    ? LEVEL_NAMES[selectedSubject]?.color || 'from-primary-500 to-indigo-500'
    : 'from-primary-500 to-indigo-500';

  const importedCount = materials.filter((m) => m.type === 'pdf').length;

  return (
    <div className="flex flex-col h-full">
      <input ref={seedFileRef} type="file" accept=".pdf" className="hidden" onChange={handleSeedFile} />
      <input ref={customFileRef} type="file" accept=".pdf" className="hidden" onChange={handleCustomImport} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}

      {/* ═══════ Hero 区域 ═══════ */}
      <div className="relative overflow-hidden px-8 pt-8 pb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-gray-50/80 via-white to-primary-50/30 dark:from-gray-900 dark:via-gray-950 dark:to-primary-950/20" />
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary-500/5 dark:bg-primary-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
        <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-amber-500/5 dark:bg-amber-500/10 rounded-full blur-3xl" />
        <div className="relative">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-primary-200/50 dark:shadow-none">
                <BookOpen size={28} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-gray-900 dark:text-gray-100">考研知识库</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">计算机 · 电子类考研教材，AI 智能学习助手</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 rounded-xl">
                <Library size={14} className="text-gray-400" />
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                  {importedCount} 本已导入
                </span>
              </div>
              {isPro && (
                <button
                  onClick={() => customFileRef.current?.click()}
                  disabled={customImporting}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-xl transition-all"
                  title="自定义导入 PDF"
                >
                  {customImporting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Scan size={14} />
                  )}
                  <span className="text-xs font-bold">导入</span>
                </button>
              )}
              {isPro ? (
                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 rounded-xl shadow-sm">
                  <Crown size={14} className="text-white" />
                  <span className="text-xs font-bold text-white">Pro 会员</span>
                </div>
              ) : (
                <button
                  onClick={() => setShowUpgrade(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-xl transition-all group"
                >
                  <Lock size={14} className="text-gray-400 group-hover:text-amber-500" />
                  <span className="text-xs font-bold text-gray-500 group-hover:text-amber-600 dark:text-gray-400">
                    升级 Pro
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ═══════ 三栏主体 ═══════ */}
      <div className="flex-1 flex gap-3 min-h-0 px-8 pb-4">

        {/* ── 左栏：科目 ── */}
        <div className="w-52 flex-shrink-0 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden">
          <div className="p-4 border-b border-gray-50 dark:border-gray-800">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-[0.2em]">科目</p>
          </div>
          <div className="p-2 space-y-0.5">
            {SUBJECTS.map((subject) => {
              const isActive = selectedSubject === subject.id;
              const grad = LEVEL_NAMES[subject.id]?.color || 'from-gray-500 to-gray-600';
              const catMaterialCount = entries.filter((e) => e.subject === subject.id).length;
              return (
                <button
                  key={subject.id}
                  onClick={() => handleSubjectChange(subject.id)}
                  className={`relative w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm transition-all group ${
                    isActive
                      ? 'bg-gradient-to-r from-primary-50 to-indigo-50 dark:from-primary-900/20 dark:to-indigo-900/20 shadow-sm'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                  }`}
                >
                  {isActive && (
                    <div className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 rounded-full bg-gradient-to-b ${subjectGradient}`} />
                  )}
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-base transition-transform ${
                    isActive
                      ? `bg-gradient-to-br ${grad} text-white shadow-sm scale-110`
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500 group-hover:scale-105'
                  }`}>
                    {subject.icon}
                  </div>
                  <div className="text-left">
                    <p className={`text-xs font-bold ${isActive ? 'text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-gray-400'}`}>
                      {subject.name}
                    </p>
                    <p className="text-[10px] text-gray-400">{catMaterialCount} 本教材</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── 中栏：教材列表 ── */}
        <div className="w-80 flex-shrink-0 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden">
          {!selectedSubject ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 p-8 text-center">
              <div className="w-16 h-16 bg-gray-50 dark:bg-gray-800 rounded-2xl flex items-center justify-center mb-4 animate-pulse">
                <BookOpen size={28} className="text-gray-300 dark:text-gray-600" />
              </div>
              <p className="text-sm font-bold text-gray-400">选择左侧科目</p>
              <p className="text-xs text-gray-300 dark:text-gray-500 mt-1">浏览对应的考研教材</p>
            </div>
          ) : isLoading ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 size={24} className="animate-spin text-primary-500" />
            </div>
          ) : (
            <div className="overflow-y-auto h-full">
              <div className="sticky top-0 bg-white dark:bg-gray-900 z-10 p-4 border-b border-gray-50 dark:border-gray-800">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full bg-gradient-to-br ${subjectGradient}`} />
                  <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{subjectInfo?.name}</p>
                  <span className="text-xs text-gray-400 ml-auto">{entries.length} 项</span>
                </div>
              </div>
              {chapters.map((chapter) => (
                <div key={chapter}>
                  <button
                    onClick={() => setSelectedChapter(selectedChapter === chapter ? null : chapter)}
                    className={`w-full flex items-center gap-2 px-4 py-3 text-xs font-bold transition-all ${
                      selectedChapter === chapter
                        ? 'bg-primary-50/50 dark:bg-primary-900/10 text-primary-700 dark:text-primary-300'
                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50'
                    }`}
                  >
                    <ChevronRight size={12}
                      className={`transition-transform duration-200 ${selectedChapter === chapter ? 'rotate-90' : ''}`}
                    />
                    {chapter}
                    <span className="ml-auto text-[10px] text-gray-400">
                      {entries.filter((e) => e.chapter === chapter).length}
                    </span>
                  </button>
                  {selectedChapter === chapter && (
                    <div className="pb-1">
                      {entries.filter((e) => e.chapter === chapter).map((entry) => {
                        const imported = isImported(entry);
                        return (
                          <div
                            key={entry.id}
                            onClick={() => selectEntry(entry)}
                            className={`mx-2 px-3 py-2.5 rounded-xl cursor-pointer transition-all group ${
                              selectedEntry?.id === entry.id
                                ? 'bg-gradient-to-r from-primary-50 to-indigo-50 dark:from-primary-900/20 dark:to-indigo-900/20 shadow-sm border border-primary-100 dark:border-primary-800'
                                : 'hover:bg-gray-50 dark:hover:bg-gray-800/50 border border-transparent'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
                                imported
                                  ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400'
                                  : 'bg-gray-100 dark:bg-gray-800 text-gray-400'
                              }`}>
                                {imported ? <CheckCircle size={16} /> : <FileText size={16} />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className={`text-xs font-bold truncate ${
                                  selectedEntry?.id === entry.id
                                    ? 'text-primary-700 dark:text-primary-300'
                                    : 'text-gray-800 dark:text-gray-200'
                                }`}>
                                  {entry.title}
                                </p>
                                <div className="flex items-center gap-2 mt-1.5">
                                  {imported ? (
                                    <span className="flex items-center gap-1 text-[10px] text-green-600 dark:text-green-400 font-bold">
                                      <CheckCircle size={9} />
                                      已导入
                                    </span>
                                  ) : (
                                    <span
                                      onClick={(e) => { e.stopPropagation(); handleSeedImport(entry.id); }}
                                      className="flex items-center gap-1 text-[10px] text-primary-500 hover:text-primary-700 font-bold transition-colors cursor-pointer"
                                    >
                                      {importingId === entry.id ? (
                                        <Loader2 size={9} className="animate-spin" />
                                      ) : (
                                        <Upload size={9} />
                                      )}
                                      {importingId === entry.id ? '导入中...' : '导入 PDF'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── 右栏：详情 ── */}
        <div className="flex-1 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden">
          {!selectedEntry ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 p-10 text-center">
              <div className="w-20 h-20 bg-gradient-to-br from-primary-50 to-indigo-50 dark:from-primary-900/20 dark:to-indigo-900/20 rounded-3xl flex items-center justify-center mb-5 animate-pulse">
                <BookMarked size={36} className="text-primary-400" />
              </div>
              <p className="text-base font-bold text-gray-500 dark:text-gray-400">选择一本教材</p>
              <p className="text-sm text-gray-400 mt-1">导入 PDF 后即可用 AI 问答学习</p>
            </div>
          ) : (
            <div className="overflow-y-auto h-full p-6 space-y-5">
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${subjectGradient} flex items-center justify-center flex-shrink-0 shadow-sm`}>
                  <BookOpen size={20} className="text-white" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-500 rounded-full">
                      {subjectInfo?.name}
                    </span>
                    {selectedEntry.tags.slice(1, 3).map((tag) => (
                      <span key={tag} className="text-[10px] px-2 py-0.5 bg-primary-50 dark:bg-primary-900/20 text-primary-500 rounded-full">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <h2 className="text-xl font-black text-gray-900 dark:text-gray-100 mt-2">{selectedEntry.title}</h2>
                  <p className="text-sm text-gray-400 mt-1 leading-relaxed">{selectedEntry.content}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isImported(selectedEntry) ? (
                  <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 border border-green-200 dark:border-green-800 rounded-xl">
                    <CheckCircle size={16} className="text-green-500" />
                    <span className="text-sm font-bold text-green-700 dark:text-green-300">已导入，可用 AI 问答</span>
                  </div>
                ) : (
                  <button
                    onClick={() => handleSeedImport(selectedEntry.id)}
                    disabled={importingId === selectedEntry.id}
                    className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-primary-600 to-indigo-600 hover:from-primary-700 hover:to-indigo-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-sm font-bold rounded-xl transition-all hover:scale-105 disabled:scale-100 shadow-lg shadow-primary-200/30 dark:shadow-none"
                  >
                    {importingId === selectedEntry.id ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : <Upload size={16} />}
                    {importingId === selectedEntry.id ? '导入中...' : '导入 PDF 教材'}
                  </button>
                )}
              </div>

              <div className="p-4 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-2xl border border-blue-100 dark:border-blue-800">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
                    <FileText size={16} className="text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-blue-700 dark:text-blue-300 mb-0.5">导入说明</p>
                    <p className="text-xs text-blue-600 dark:text-blue-400/80 leading-relaxed">
                      选择 PDF 文件上传（建议按章节分批导入）。系统将自动提取内容建立 RAG 索引，之后可在下方 AI 问答面板中提问。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ═══════ AI 问答 ═══════ */}
      <div className="px-8 pb-6">
        <RagPanel
          initialContext={selectedEntry ? `根据教材《${selectedEntry.title}》回答：` : undefined}
        />
      </div>
    </div>
  );
}
