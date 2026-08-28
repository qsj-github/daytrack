import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ExternalLink, FileText, BookOpen, CheckCircle, BookMarked, StickyNote,
  Highlighter, MessageSquare, Bookmark, Trash2, ChevronRight,
} from 'lucide-react';
import { useMaterialStore } from '@/store/useMaterialStore';
import { useAuthStore } from '@/store/useAuthStore';
import { type MaterialStatus, type PDFAnnotation } from '@/types';
import { getAnnotations, addAnnotation, deleteAnnotation, getAnnotationStats } from '@/services/pdfAnnotationService';
import { AiSummaryPanel } from '@/components/AiSummaryPanel';
import { MermaidBlock } from '@/components/MermaidBlock';
import { PdfViewerPanel } from '@/components/PdfViewerPanel';

/**
 * 资料详情页面
 * 功能：
 * 1. 显示资料基本信息（标题、类型、难度、状态）
 * 2. 内容预览（文章 iframe / PDF iframe）
 * 3. AI 总结面板（生成/显示摘要、要点、知识卡片）
 * 4. Mermaid 脑图展示
 */

// 状态选项配置
const STATUS_OPTIONS: { value: MaterialStatus; label: string; icon: typeof BookOpen }[] = [
  { value: 'not-started', label: '未开始', icon: BookOpen },
  { value: 'in-progress', label: '进行中', icon: FileText },
  { value: 'completed', label: '已完成', icon: CheckCircle },
];

// 难度等级中文映射
const DIFFICULTY_LABELS = {
  beginner: '入门',
  intermediate: '进阶',
  advanced: '高级',
} as const;

// 读取指定资料的学习笔记（localStorage 不可用时返回空串）
function loadMaterialNote(materialId?: string): string {
  if (!materialId) return '';
  try {
    return localStorage.getItem(`daytrack_material_note_${materialId}`) || '';
  } catch {
    return '';
  }
}

/**
 * 资料详情页组件
 */
export function MaterialDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const pageParam = searchParams.get('page');
  const currentUser = useAuthStore((s) => s.currentUser);

  // 从 store 获取资料状态和方法
  const { materials, fetchMaterials, updateMaterial } = useMaterialStore();

  // 笔记状态（按资料 id 隔离存储；notesId 记录当前 notes 所属资料）
  const [notes, setNotes] = useState(() => loadMaterialNote(id));
  const [notesId, setNotesId] = useState(id);

  // 路由切换（id 变化）时重新加载新资料的笔记
  useEffect(() => {
    if (notesId === id) return;
    setNotes(loadMaterialNote(id));
    setNotesId(id);
  }, [notesId, id]);

  // 批注状态
  const [annotations, setAnnotations] = useState<PDFAnnotation[]>([]);
  const [showAnnotationSidebar, setShowAnnotationSidebar] = useState(false);
  const [annotationStats, setAnnotationStats] = useState({ highlights: 0, notes: 0, bookmarks: 0, pages: 0 });
  const [newNote, setNewNote] = useState('');
  // 跟踪 PDF 阅读器当前页码，批注/书签记录到用户正在阅读的页
  const [pdfCurrentPage, setPdfCurrentPage] = useState(1);

  // 页面加载时获取资料列表
  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  // 加载批注数据
  const loadAnnotations = useCallback(async () => {
    if (!id || !currentUser) return;
    try {
      const [anns, stats] = await Promise.all([
        getAnnotations(id, currentUser.id),
        getAnnotationStats(id, currentUser.id),
      ]);
      setAnnotations(anns);
      setAnnotationStats(stats);
    } catch (err) {
      console.error('[MaterialDetailPage] 加载批注失败:', err);
    }
  }, [id, currentUser]);

  useEffect(() => {
    loadAnnotations();
  }, [loadAnnotations]);

  // 添加笔记批注（记录到 PDF 阅读器当前页）
  const handleAddNote = useCallback(async () => {
    if (!id || !currentUser || !newNote.trim()) return;
    await addAnnotation({
      userId: currentUser.id,
      materialId: id,
      page: pdfCurrentPage,
      type: 'note',
      comment: newNote.trim(),
    });
    setNewNote('');
    loadAnnotations();
  }, [id, currentUser, newNote, loadAnnotations, pdfCurrentPage]);

  // 添加书签
  const handleAddBookmark = useCallback(async (page: number) => {
    if (!id || !currentUser) return;
    await addAnnotation({
      userId: currentUser.id,
      materialId: id,
      page,
      type: 'bookmark',
    });
    loadAnnotations();
  }, [id, currentUser, loadAnnotations]);

  // 删除批注
  const handleDeleteAnnotation = useCallback(async (annId: number) => {
    if (!currentUser) return;
    await deleteAnnotation(annId, currentUser.id);
    loadAnnotations();
  }, [currentUser, loadAnnotations]);

  // 从列表中找到当前资料
  const material = materials.find(m => m.id === id);

  // 自动保存笔记（notes 仍属于旧资料时跳过，避免旧笔记写入新资料的 key）
  useEffect(() => {
    const timer = setTimeout(() => {
      if (id && notesId === id) localStorage.setItem(`daytrack_material_note_${id}`, notes);
    }, 500);
    return () => clearTimeout(timer);
  }, [notes, id, notesId]);

  // 资料不存在时显示提示
  if (!material) {
    return (
      <div className="max-w-4xl mx-auto p-8">
        <div className="flex flex-col items-center justify-center py-20">
          <p className="text-gray-500 font-bold">资料不存在</p>
          <button onClick={() => navigate('/materials')} className="mt-4 text-sm text-primary-600 hover:underline">
            返回资料库
          </button>
        </div>
      </div>
    );
  }

  /**
   * 处理状态变更
   * 当用户点击不同状态按钮时，更新资料状态
   */
  const handleStatusChange = (status: MaterialStatus) => {
    updateMaterial(material.id, { status });
  };

  // 安全校验：只允许 http/https 协议，防止 javascript: 等 XSS
  const safeHref = (() => {
    if (!material.url) return null;
    try {
      const parsed = new URL(material.url);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? material.url : null;
    } catch {
      return null;
    }
  })();

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {/* ========== 顶部导航栏 ========== */}
      <div className="flex items-center justify-between">
        {/* 返回按钮 */}
        <button
          onClick={() => navigate('/materials')}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
        >
          <ArrowLeft size={16} />
          返回资料库
        </button>

        {/* 如果是知识库导入的资料，显示关联入口 */}
        {material && !material.tags.includes('custom') && material.tags.length > 0 && (
          <button
            onClick={() => navigate('/knowledge')}
            className="flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 dark:text-primary-400 transition-colors"
          >
            <BookMarked size={16} />
            查看在知识库中
          </button>
        )}

        <div className="flex items-center gap-2">
          {/* 批注侧栏开关 */}
          {material.type === 'pdf' && (
            <button
              onClick={() => setShowAnnotationSidebar(!showAnnotationSidebar)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                showAnnotationSidebar
                  ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                  : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <Highlighter size={12} />
              批注
              {annotationStats.highlights + annotationStats.notes + annotationStats.bookmarks > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 bg-yellow-200 dark:bg-yellow-800 text-yellow-700 dark:text-yellow-300 rounded-full text-[10px]">
                  {annotationStats.highlights + annotationStats.notes + annotationStats.bookmarks}
                </span>
              )}
            </button>
          )}

          {/* 状态切换按钮组 */}
          <div className="flex items-center gap-1">
          {STATUS_OPTIONS.map(opt => (
            <button
              key={opt.value}
              onClick={() => handleStatusChange(opt.value)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                material.status === opt.value
                  ? opt.value === 'completed' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                    : opt.value === 'in-progress' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                    : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'
                  : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <opt.icon size={12} />
              {opt.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* ========== 标题和元信息 ========== */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
          {material.title}
        </h1>
        <div className="flex items-center gap-3 text-sm text-gray-400">
          {/* 资料类型 */}
          <span>{material.type === 'pdf' ? 'PDF' : '文章'}</span>
          <span>{DIFFICULTY_LABELS[material.difficulty]}</span>
          {/* 原文链接（仅文章类型有） */}
          {material.url && (
            <a
              href={safeHref || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary-600 hover:underline"
            >
              原文链接 <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {/* ========== AI 总结面板 ========== */}
      {/* 显示 AI 生成的摘要、要点、知识卡片 */}
      <AiSummaryPanel material={material} />

      {/* ========== 内容预览区 ========== */}
      <section className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
            内容预览
          </h3>
          {/* PDF 批注工具栏 */}
          {material.type === 'pdf' && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleAddBookmark(pdfCurrentPage)}
                title="添加书签"
                className="p-1.5 rounded-md text-gray-400 hover:text-yellow-600 hover:bg-yellow-50 dark:hover:bg-yellow-900/20 transition-colors"
              >
                <Bookmark size={14} />
              </button>
              <button
                onClick={() => setShowAnnotationSidebar(!showAnnotationSidebar)}
                title="笔记"
                className="p-1.5 rounded-md text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
              >
                <MessageSquare size={14} />
              </button>
            </div>
          )}
        </div>

        {/* 预览容器 + 批注侧栏 */}
        <div className="flex">
          <div className={showAnnotationSidebar && material.type === 'pdf' ? 'flex-1' : 'w-full'}>
            <div className="h-[600px]">
              {material.type === 'article' && safeHref ? (
                <iframe
                  src={safeHref}
                  className="w-full h-full border-0"
                  title={material.title}
                  sandbox="allow-same-origin"
                />
              ) : material.type === 'pdf' && material.pdfData ? (
                <PdfViewerPanel data={material.pdfData} className="h-full" initialPage={pageParam ? parseInt(pageParam, 10) : undefined} onPageChange={setPdfCurrentPage} />
              ) : (
                <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                  {material.type === 'pdf' ? 'PDF 文件预览不可用' : '无内容可预览'}
                </div>
              )}
            </div>
          </div>

          {/* 批注侧栏 */}
          {showAnnotationSidebar && material.type === 'pdf' && (
            <div className="w-72 border-l border-gray-100 dark:border-gray-800 flex flex-col h-[600px]">
              <div className="p-3 border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-gray-600 dark:text-gray-400">批注笔记</h4>
                  <button
                    onClick={() => setShowAnnotationSidebar(false)}
                    className="p-1 rounded text-gray-400 hover:text-gray-600"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
                {/* 批注统计 */}
                <div className="flex gap-3 text-[10px] text-gray-400">
                  <span className="flex items-center gap-1"><Highlighter size={10} className="text-yellow-500" /> {annotationStats.highlights}</span>
                  <span className="flex items-center gap-1"><MessageSquare size={10} className="text-blue-500" /> {annotationStats.notes}</span>
                  <span className="flex items-center gap-1"><Bookmark size={10} className="text-green-500" /> {annotationStats.bookmarks}</span>
                </div>
              </div>

              {/* 添加笔记 */}
              <div className="p-3 border-b border-gray-100 dark:border-gray-800">
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="添加笔记..."
                  rows={2}
                  className="w-full text-xs rounded-md p-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary-400"
                  style={{
                    backgroundColor: 'var(--color-canvas, #fafafa)',
                    border: '1px solid var(--color-hairline, #e5e7eb)',
                    color: 'var(--color-ink, #111)',
                  }}
                />
                <button
                  onClick={handleAddNote}
                  disabled={!newNote.trim()}
                  className="mt-1.5 w-full py-1.5 text-xs font-bold rounded-md bg-primary-500 text-white hover:bg-primary-600 disabled:opacity-40 transition-colors"
                >
                  添加笔记
                </button>
              </div>

              {/* 批注列表 */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {annotations.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-8">暂无批注</p>
                ) : (
                  annotations.map((ann) => (
                    <div
                      key={ann.id}
                      className="group p-2.5 rounded-lg border border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {ann.type === 'highlight' && <Highlighter size={10} className="text-yellow-500" />}
                          {ann.type === 'note' && <MessageSquare size={10} className="text-blue-500" />}
                          {ann.type === 'bookmark' && <Bookmark size={10} className="text-green-500" />}
                          <span className="text-[10px] text-gray-400">第 {ann.page} 页</span>
                        </div>
                        <button
                          onClick={() => ann.id != null && handleDeleteAnnotation(ann.id)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-gray-300 hover:text-red-500 transition-all"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                      {ann.selectedText && (
                        <p className="text-[10px] text-gray-500 mt-1 line-clamp-2 italic border-l-2 border-yellow-300 pl-1.5">
                          {ann.selectedText}
                        </p>
                      )}
                      {ann.comment && (
                        <p className="text-xs text-gray-700 dark:text-gray-300 mt-1">{ann.comment}</p>
                      )}
                      <span className="text-[9px] text-gray-300 mt-1 block">
                        {new Date(ann.createdAt).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ========== AI 脑图区域 ========== */}
      {/* 显示 AI 生成的 Mermaid 脑图 */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800">
        <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-4">
          AI 脑图
        </h3>
        <MermaidBlock code={material.mermaidCode || ''} />
      </section>

      {/* ========== 笔记区域 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2 mb-4">
          <StickyNote size={14} className="text-gray-400" />
          <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
            学习笔记
          </h3>
        </div>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="记录学习心得、重点摘要、疑问..."
          rows={5}
          className="w-full resize-y rounded-lg p-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"
          style={{
            backgroundColor: 'var(--color-canvas, #fafafa)',
            border: '1px solid var(--color-hairline, #e5e7eb)',
            color: 'var(--color-ink, #111)',
            minHeight: '100px',
          }}
        />
      </section>

    </div>
  );
}