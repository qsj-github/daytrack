import { useEffect, useState, useRef, useCallback } from 'react';
import { Play, ChevronLeft, ChevronRight, BookOpen, ChevronDown, List, FileWarning } from 'lucide-react';
import { useTextbookStore } from '@/store/useTextbookStore';
import { textbookService } from '@/services/textbookService';
import { useAuthStore } from '@/store/useAuthStore';
import { getSectionNodes, getChapterTitle, findChapterById, getNodePdfLocation, getSectionPageRange, computeSectionScrollProgress, getPdfUrl, getPdfFileName } from '@/data/textbook/chapterTree';
import { toSubjectName } from '@/services/subjectConstants';
import { buildPdfViewerHash, buildPdfViewerSrc } from '@/utils/pdf';
import { ChapterMaterialsDrawer } from './ChapterMaterialsDrawer';
import { ChapterCatalogDrawer } from './ChapterCatalogDrawer';

interface Props {
  subject: string;
  nodeId: string | null;
  onPractice: (nodeId: string, questionIds: string[]) => void;
  onSubjectChange: (newSubject: string) => void;
  onNodeChange: (newNodeId: string) => void;
}

/** 408 四科教材 */
const SUBJECTS = [
  { id: 'wangdao-structures', name: '数据结构' },
  { id: 'wangdao-organization', name: '组成原理' },
  { id: 'wangdao-os', name: '操作系统' },
  { id: 'wangdao-network', name: '计算机网络' },
];

export function TextbookReader({ subject, nodeId, onPractice, onSubjectChange, onNodeChange }: Props) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { markAsReading, markAsCompletedIfEligible } = useTextbookStore();

  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [pdfMissing, setPdfMissing] = useState(false);
  const [subjectMenuOpen, setSubjectMenuOpen] = useState(false);
  const [uiHover, setUiHover] = useState<'bottom' | null>(null);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [iframeReady, setIframeReady] = useState(true);
  const [iframeKey, setIframeKey] = useState(0);

  const readTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLElement>(null);
  const pdfAreaRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const uiHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iframeLoadedRef = useRef(false);
  const prevPdfUrlRef = useRef<string | null>(null);
  const targetPageRef = useRef(1);

  const clearUiHideTimer = useCallback(() => {
    if (uiHideTimerRef.current) {
      clearTimeout(uiHideTimerRef.current);
      uiHideTimerRef.current = null;
    }
  }, []);

  const scheduleUiHide = useCallback((delayMs: number) => {
    clearUiHideTimer();
    uiHideTimerRef.current = setTimeout(() => {
      setUiHover(null);
    }, delayMs);
  }, [clearUiHideTimer]);

  const openMaterials = useCallback(() => {
    setMaterialsOpen(true);
  }, []);

  const jumpToPage = useCallback((page: number) => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const iwin = iframe.contentWindow;
      if (iwin) {
        const newHash = buildPdfViewerHash(page);
        if (iwin.location.hash !== newHash) {
          iwin.location.hash = newHash;
        }
        iwin.dispatchEvent(new Event('resize'));
      }
    } catch {
      // ignore cross-origin
    }
  }, []);

  const triggerIframeResize = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const iwin = iframe.contentWindow;
      if (iwin) iwin.dispatchEvent(new Event('resize'));
    } catch {
      // ignore cross-origin
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    iframeLoadedRef.current = true;
    setIframeLoading(false);
    // iframe 加载完成后，跳转到目标页码（因为 viewerSrc 固定 page=1）
    jumpToPage(targetPageRef.current);
  }, [jumpToPage]);

  // 教材 PDF 可用性探测：仅 HTTP 状态异常（404 等）判定为缺失显示放置指引；
  // 网络错误/离线时保留 iframe，由 viewer 自行报错
  useEffect(() => {
    let cancelled = false;
    setPdfMissing(false);
    setIframeLoading(true);
    fetch(getPdfUrl(subject, 0), { method: 'HEAD' })
      .then(res => { if (!cancelled) setPdfMissing(!res.ok); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [subject]);

  // pdfjs-viewer 与应用同源，可直接读取 viewer 全局的当前页码（不可读时返回 null）
  const getCurrentPdfPage = useCallback((): number | null => {
    const iframe = iframeRef.current;
    if (!iframe) return null;
    try {
      const app = (iframe.contentWindow as (Window & { PDFViewerApplication?: { page?: number } }) | null)?.PDFViewerApplication;
      const page = app?.page;
      return typeof page === 'number' && page > 0 ? page : null;
    } catch {
      return null;
    }
  }, []);

  // 使用回调 ref 监听 PDF 区域 DOM 元素的挂载/卸载，在元素挂载时绑定 ResizeObserver
  const pdfAreaCallbackRef = useCallback((node: HTMLDivElement | null) => {
    // 先清理旧的 observer
    if (resizeObserverRef.current) {
      resizeObserverRef.current.disconnect();
      resizeObserverRef.current = null;
    }
    if (resizeTimerRef.current) {
      clearTimeout(resizeTimerRef.current);
      resizeTimerRef.current = null;
    }

    pdfAreaRef.current = node;

    if (node && typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = setTimeout(() => {
          triggerIframeResize();
        }, 100);
      });
      observer.observe(node);
      resizeObserverRef.current = observer;
    }
  }, [triggerIframeResize]);

  const iframeCallbackRef = useCallback((node: HTMLIFrameElement | null) => {
    iframeRef.current = node;
    // 新 iframe 挂载时，重置加载状态标记
    if (node) {
      iframeLoadedRef.current = false;
    }
  }, []);

  // 监听窗口大小变化
  useEffect(() => {
    const handleWindowResize = () => {
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      resizeTimerRef.current = setTimeout(() => {
        triggerIframeResize();
      }, 100);
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
        resizeObserverRef.current = null;
      }
      if (resizeTimerRef.current) {
        clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = null;
      }
    };
  }, [triggerIframeResize]);

  // 切换科目时关闭下拉菜单/目录抽屉
  const handleSubjectSwitch = useCallback((newSubject: string) => {
    if (newSubject === subject) {
      setSubjectMenuOpen(false);
      return;
    }
    setMaterialsOpen(false);
    setSubjectMenuOpen(false);
    onSubjectChange(newSubject);
  }, [subject, onSubjectChange]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localY = e.clientY - rect.top;
    const h = rect.height;
    clearUiHideTimer();
    if (localY > h - 80) setUiHover('bottom');
    else setUiHover(null);
  };

  const handleFooterLeave = useCallback(() => {
    scheduleUiHide(300);
  }, [scheduleUiHide]);

  const handleFooterEnter = useCallback(() => {
    clearUiHideTimer();
    setUiHover('bottom');
  }, [clearUiHideTimer]);

  const lastMouseMoveRef = useRef(Date.now());
  const uiHoverRef = useRef<'bottom' | null>(null);
  useEffect(() => { uiHoverRef.current = uiHover; }, [uiHover]);
  const handleMouseMoveWithTs = (e: React.MouseEvent) => {
    lastMouseMoveRef.current = Date.now();
    handleMouseMove(e);
  };

  useEffect(() => {
    if (!nodeId) return;
    const idleTimer = setInterval(() => {
      if (uiHoverRef.current !== null) {
        const elapsed = Date.now() - lastMouseMoveRef.current;
        if (elapsed > 600) {
          setUiHover(null);
        }
      }
    }, 200);
    return () => clearInterval(idleTimer);
  }, [nodeId]);

  const subjectMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!subjectMenuOpen) return;
    const handleDocClick = (e: MouseEvent) => {
      if (subjectMenuRef.current && !subjectMenuRef.current.contains(e.target as Node)) {
        setSubjectMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [subjectMenuOpen]);

  const pdfLocation = nodeId ? getNodePdfLocation(subject, nodeId) : undefined;
  const pdfIndex = pdfLocation?.pdfIndex ?? 0;
  const pdfUrl = getPdfUrl(subject, pdfIndex);
  const targetPage = pdfLocation?.page ?? 1;
  const viewerSrc = buildPdfViewerSrc(pdfUrl, 1);

  // 同步 targetPage 到 ref，并在 iframe 已加载时跳页
  useEffect(() => {
    targetPageRef.current = targetPage;
    if (iframeLoadedRef.current) {
      jumpToPage(targetPage);
    }
  }, [targetPage, jumpToPage]);

  // 科目切换时：两阶段切换 - 先卸载旧 iframe（取消所有请求），延迟后再挂载新 iframe
  // 使用 200ms 延迟确保浏览器完全取消旧请求，避免并发大文件请求导致 Vite 服务器崩溃
  useEffect(() => {
    if (prevPdfUrlRef.current === pdfUrl) return;

    // 首次挂载：不卸载，直接加载
    if (prevPdfUrlRef.current === null) {
      prevPdfUrlRef.current = pdfUrl;
      return;
    }

    prevPdfUrlRef.current = pdfUrl;
    iframeLoadedRef.current = false;
    setIframeLoading(true);

    // 第一阶段：卸载 iframe，强制浏览器取消所有正在进行的请求
    setIframeReady(false);

    // 第二阶段：等待 200ms 后重新挂载新 iframe，确保旧请求完全取消
    const timerId = setTimeout(() => {
      setIframeKey(k => k + 1);
      setIframeReady(true);
    }, 200);

    return () => {
      clearTimeout(timerId);
    };
  }, [pdfUrl]);

  useEffect(() => {
    if (!nodeId) {
      setQuestionIds([]);
      return;
    }
    let cancelled = false;
    // textbookService 已被 useTextbookStore←静态 TextbookPage 钉在主包，
    // 动态 import 无分包效果，直接静态调用
    textbookService.getQuestionIdsByNode(nodeId).then((ids) => {
      if (!cancelled) setQuestionIds(ids);
    }).catch(() => {
      if (!cancelled) setQuestionIds([]);
    });
    return () => { cancelled = true; };
  }, [nodeId]);

  useEffect(() => {
    if (!nodeId || !currentUser) return;
    readTimerRef.current = setInterval(() => {
      // 以 PDF 当前页码估算本节阅读进度（0-1），供章节完成判定使用
      const page = getCurrentPdfPage();
      let scrollProgress: number | undefined;
      if (page != null) {
        const range = getSectionPageRange(subject, nodeId);
        // 单页区间（相邻小节共起始页）也需给出进度，否则该小节永远无法完成
        if (range) scrollProgress = computeSectionScrollProgress(range, page);
      }
      markAsReading(currentUser.id, subject, nodeId, scrollProgress);
    }, 5000);
    return () => {
      if (readTimerRef.current) clearInterval(readTimerRef.current);
    };
  }, [nodeId, currentUser, subject, markAsReading, getCurrentPdfPage]);

  useEffect(() => {
    return () => {
      if (!nodeId || !currentUser) return;
      const id = `${currentUser.id}:${subject}:${nodeId}`;
      const latest = useTextbookStore.getState().progress;
      const existing = latest.find((p) => p.id === id);
      if (existing) {
        markAsCompletedIfEligible(
          currentUser.id, subject, nodeId,
          existing.readingMs, existing.scrollPosition,
        );
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId]);

  const sectionNodes = getSectionNodes(subject);
  const currentChapter = nodeId ? findChapterById(subject, nodeId) : null;
  const currentSection = currentChapter?.section ?? '';
  const currentSectionIndex = currentSection
    ? sectionNodes.findIndex((n) => n.section === currentSection)
    : -1;
  const prevNode = currentSectionIndex > 0 ? sectionNodes[currentSectionIndex - 1] : null;
  const nextNode = currentSectionIndex >= 0 && currentSectionIndex < sectionNodes.length - 1
    ? sectionNodes[currentSectionIndex + 1]
    : null;

  const chapterPath = currentChapter
    ? `${getChapterTitle(subject, currentChapter.chapterNum)} / ${currentChapter.section} ${currentChapter.sectionName}`
    : '';

  if (!nodeId) {
    return (
      <div
        className="flex-1 relative flex flex-col items-center justify-center gap-3"
        style={{ color: 'var(--color-stone)' }}
      >
        <BookOpen size={48} style={{ opacity: 0.4 }} />
        <p className="text-body-md">暂无章节可学习</p>
      </div>
    );
  }

  return (
    <main
      ref={containerRef}
      onMouseMove={handleMouseMoveWithTs}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <header
        className="flex-shrink-0 z-30 flex items-center justify-between px-4 py-2 border-b backdrop-blur-md shadow-sm"
        style={{
          borderColor: 'var(--color-hairline)',
          backgroundColor: 'var(--color-canvas)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={() => setCatalogOpen(v => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-caption-bold transition-colors hover:bg-[var(--color-surface)] flex-shrink-0"
            style={{ color: 'var(--color-primary)' }}
            aria-label="章节目录"
            title="章节目录"
          >
            <List size={15} />
            目录
          </button>

          <div ref={subjectMenuRef} className="relative flex-shrink-0">
            <button
              onClick={() => setSubjectMenuOpen(prev => !prev)}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-caption-bold transition-colors hover:bg-[var(--color-surface)]"
              style={{ color: 'var(--color-primary)' }}
              title="切换科目"
            >
              {toSubjectName(subject)}
              <ChevronDown
                size={12}
                style={{
                  transition: 'transform 0.15s',
                  transform: subjectMenuOpen ? 'rotate(180deg)' : 'none',
                }}
              />
            </button>
            {subjectMenuOpen && (
              <div
                className="absolute top-full left-0 mt-1 py-1 rounded-md min-w-[120px] animate-fade-in"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  boxShadow: 'var(--shadow-sm)',
                  zIndex: 60,
                }}
              >
                {SUBJECTS.map(s => {
                  const active = s.id === subject;
                  return (
                    <button
                      key={s.id}
                      onClick={() => handleSubjectSwitch(s.id)}
                      className="w-full text-left px-3 py-1.5 text-caption transition-colors hover:bg-[var(--color-surface)]"
                      style={{
                        color: active ? 'var(--color-primary)' : 'var(--color-charcoal)',
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <span style={{ color: 'var(--color-stone)' }} className="text-caption flex-shrink-0">/</span>
          <button
            onClick={() => prevNode && onNodeChange(prevNode.id)}
            disabled={!prevNode}
            aria-label="上一节"
            title="上一节"
            className="flex items-center gap-0.5 text-caption transition-opacity hover:opacity-80 disabled:opacity-30 flex-shrink-0"
            style={{ color: 'var(--color-steel)' }}
          >
            <ChevronLeft size={15} />
          </button>
          <span
            className="text-caption truncate flex-1 min-w-0"
            style={{ color: 'var(--color-ink)' }}
            title={chapterPath}
          >
            <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              第{currentChapter?.chapterNum}章
            </span>
            <span style={{ color: 'var(--color-stone)', margin: '0 4px' }}>/</span>
            {currentChapter?.section} {currentChapter?.sectionName}
          </span>
          {pdfLocation && (
            <span
              className="text-micro flex-shrink-0 px-1.5 py-0.5 rounded-sm"
              style={{
                color: 'var(--color-steel)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline-soft)',
              }}
              title={`目标页码：第 ${targetPage} 页`}
            >
              第 {targetPage} 页
            </span>
          )}
          <button
            onClick={() => nextNode && onNodeChange(nextNode.id)}
            disabled={!nextNode}
            aria-label="下一节"
            title="下一节"
            className="flex items-center gap-0.5 text-caption transition-opacity hover:opacity-80 disabled:opacity-30 flex-shrink-0"
            style={{ color: 'var(--color-steel)' }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </header>

      <div ref={pdfAreaCallbackRef} className="flex-1 min-h-0 relative">
        {catalogOpen && (
          <ChapterCatalogDrawer
            subject={subject}
            currentNodeId={nodeId}
            onSelect={(id) => { setCatalogOpen(false); onNodeChange(id); }}
            onClose={() => setCatalogOpen(false)}
          />
        )}

        {pdfMissing ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center z-10" style={{ background: 'var(--color-surface)' }}>
            <FileWarning size={40} style={{ color: 'var(--color-stone)', opacity: 0.5 }} />
            <p className="text-body-md font-bold m-0" style={{ color: 'var(--color-ink)' }}>未检测到教材 PDF</p>
            <p className="text-caption max-w-md m-0" style={{ color: 'var(--color-steel)' }}>
              请将《{getPdfFileName(subject)}》放置到 <code>public/data/textbooks/</code>（开发环境），
              或上传至服务器教材目录并配置 <code>VITE_PDF_BASE_URL</code>（生产环境），然后刷新页面。
            </p>
          </div>
        ) : (
          <>
            {iframeLoading && (
              <div
                className="absolute flex items-center justify-center z-10"
                style={{
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  backgroundColor: 'var(--color-surface)',
                }}
              >
                <span className="text-caption" style={{ color: 'var(--color-stone)' }}>正在加载教材…</span>
              </div>
            )}
            {iframeReady && (
              <iframe
                key={iframeKey}
                ref={iframeCallbackRef}
                src={viewerSrc}
                className="border-0"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  display: 'block',
                }}
                title="教材阅读器"
                allow="fullscreen"
                onLoad={handleIframeLoad}
              />
            )}
          </>
        )}

        <footer
          onMouseEnter={handleFooterEnter}
          onMouseLeave={handleFooterLeave}
          className={`absolute z-20 transition-transform duration-200 flex items-center justify-between px-6 py-2.5 border-t backdrop-blur-md shadow-sm ${
            uiHover === 'bottom' ? 'translate-y-0' : 'translate-y-full'
          }`}
          style={{
            bottom: 0,
            left: 0,
            width: '100%',
            borderColor: 'var(--color-hairline)',
            backgroundColor: 'var(--color-canvas)',
          }}
        >
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
            {questionIds.length > 0
              ? `本章关联 ${questionIds.length} 道题目`
              : '本章暂无关联练习题'}
          </span>
          <div className="flex gap-2">
            <button
              onClick={openMaterials}
              className="btn-secondary text-caption-bold"
            >
              <BookOpen size={14} /> 本节资料
            </button>
            <button
              onClick={() => onPractice(nodeId, questionIds)}
              disabled={questionIds.length === 0}
              className="btn-primary text-caption-bold disabled:opacity-50"
            >
              <Play size={14} /> 练习本章题目
            </button>
          </div>
        </footer>

        {materialsOpen && (
          <ChapterMaterialsDrawer
            nodeId={nodeId}
            onClose={() => setMaterialsOpen(false)}
          />
        )}
      </div>
    </main>
  );
}
