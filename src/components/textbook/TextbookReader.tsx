import { useEffect, useState, useRef, useCallback } from 'react';
import { Play, ChevronLeft, ChevronRight, BookOpen, ChevronDown, List, FileQuestion, ArrowLeft } from 'lucide-react';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getSectionNodes, getChapterTitle, findChapterById, getNodePdfLocation } from '@/data/textbook/chapterTree';
import { toSubjectName } from '@/services/subjectConstants';
import { ChapterMaterialsDrawer } from './ChapterMaterialsDrawer';
import { ChapterOutlineDrawer } from './ChapterOutlineDrawer';
import { HtmlTextbookViewer, type HtmlTextbookViewerHandle } from './HtmlTextbookViewer';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';

interface Props {
  subject: string;
  nodeId: string | null;
  onPractice: (nodeId: string, questionIds: string[]) => void;
  onSubjectChange: (newSubject: string) => void;
  onNodeChange: (newNodeId: string) => void;
}

const SUBJECTS = [
  { id: 'wangdao-structures', name: '数据结构' },
  { id: 'wangdao-organization', name: '组成原理' },
  { id: 'wangdao-os', name: '操作系统' },
  { id: 'wangdao-network', name: '计算机网络' },
];

export function TextbookReader({ subject, nodeId, onPractice, onSubjectChange, onNodeChange }: Props) {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const { markAsReading, markAsCompletedIfEligible } = useTextbookStore();

  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [subjectMenuOpen, setSubjectMenuOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [uiHover, setUiHover] = useState<'bottom' | null>(null);
  const [contentLoading, setContentLoading] = useState(true);
  const [contentError, setContentError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const readTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLElement>(null);
  const htmlViewerRef = useRef<HtmlTextbookViewerHandle | null>(null);
  const uiHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentLoadedRef = useRef(false);
  const prevSubjectRef = useRef<string | null>(null);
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
    htmlViewerRef.current?.goToPage(page);
  }, []);

  const jumpToSection = useCallback((sectionNodeId: string) => {
    htmlViewerRef.current?.goToSection(sectionNodeId);
  }, []);

  const handleContentLoad = useCallback((totalPages: number) => {
    contentLoadedRef.current = true;
    setNumPages(totalPages);
    setContentLoading(false);
    setContentError(null);
  }, []);

  const handleContentError = useCallback((msg: string) => {
    setContentLoading(false);
    setContentError(msg);
  }, []);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  const handleSubjectSwitch = useCallback((newSubject: string) => {
    if (newSubject === subject) {
      setSubjectMenuOpen(false);
      return;
    }
    setMaterialsOpen(false);
    setOutlineOpen(false);
    setSubjectMenuOpen(false);
    contentLoadedRef.current = false;
    setContentLoading(true);
    setContentError(null);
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
  const targetPage = pdfLocation?.page ?? 1;

  useEffect(() => {
    targetPageRef.current = targetPage;
    if (contentLoadedRef.current) {
      if (nodeId) {
        jumpToSection(nodeId);
      } else {
        jumpToPage(targetPage);
      }
    }
  }, [nodeId, targetPage, jumpToPage, jumpToSection]);

  useEffect(() => {
    if (prevSubjectRef.current === subject) return;
    if (prevSubjectRef.current === null) {
      prevSubjectRef.current = subject;
      return;
    }
    prevSubjectRef.current = subject;
    contentLoadedRef.current = false;
    setContentLoading(true);
    setContentError(null);
    setCurrentPage(1);
  }, [subject]);

  useEffect(() => {
    if (!nodeId) {
      setQuestionIds([]);
      return;
    }
    let cancelled = false;
    import('@/services/textbookService').then(({ textbookService }) => {
      textbookService.getQuestionIdsByNode(nodeId).then((ids) => {
        if (!cancelled) setQuestionIds(ids);
      }).catch(() => {
        if (!cancelled) setQuestionIds([]);
      });
    });
    return () => { cancelled = true; };
  }, [nodeId]);

  useEffect(() => {
    if (!nodeId || !currentUser) return;
    readTimerRef.current = setInterval(() => {
      markAsReading(currentUser.id, subject, nodeId);
    }, 5000);
    return () => {
      if (readTimerRef.current) clearInterval(readTimerRef.current);
    };
  }, [nodeId, currentUser, subject, markAsReading]);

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

  const goToPrevPage = useCallback(() => {
    const p = Math.max(1, currentPage - 1);
    jumpToPage(p);
  }, [currentPage, jumpToPage]);

  const goToNextPage = useCallback(() => {
    const p = Math.min(numPages, currentPage + 1);
    jumpToPage(p);
  }, [currentPage, numPages, jumpToPage]);

  const handlePageInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const n = parseInt(e.target.value, 10);
    if (!isNaN(n) && n >= 1 && n <= numPages) {
      jumpToPage(n);
    }
  }, [numPages, jumpToPage]);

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
      className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden"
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
            onClick={() => navigate(ROUTES.LEARNING_HUB)}
            aria-label="返回"
            title="返回学习资源"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-caption-bold transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-steel)' }}
          >
            <ArrowLeft size={14} />
            返回
          </button>

          <span style={{ color: 'var(--color-stone)' }} className="text-caption flex-shrink-0">|</span>

          <button
            onClick={() => setOutlineOpen(prev => !prev)}
            aria-label={outlineOpen ? '关闭目录' : '打开目录'}
            title={outlineOpen ? '关闭目录' : '打开目录'}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-caption-bold transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: outlineOpen ? 'var(--color-primary)' : 'var(--color-steel)' }}
          >
            <List size={14} />
            目录
          </button>

          <span style={{ color: 'var(--color-stone)' }} className="text-caption flex-shrink-0">|</span>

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

        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
          <button
            onClick={goToPrevPage}
            disabled={currentPage <= 1 || contentLoading}
            className="p-1 rounded transition-colors hover:bg-[var(--color-surface)] disabled:opacity-30"
            style={{ color: 'var(--color-steel)' }}
            title="上一页"
          >
            <ChevronLeft size={14} />
          </button>
          <div className="flex items-center gap-1 text-caption" style={{ color: 'var(--color-steel)' }}>
            <input
              type="text"
              value={currentPage}
              onChange={handlePageInput}
              disabled={contentLoading || !!contentError}
              className="text-center text-caption"
              style={{
                width: 36, padding: '1px 2px',
                border: '1px solid var(--color-hairline)',
                borderRadius: 3, background: 'transparent',
                color: 'var(--color-ink)',
              }}
            />
            <span>/ {numPages || '?'}</span>
          </div>
          <button
            onClick={goToNextPage}
            disabled={!numPages || currentPage >= numPages || contentLoading}
            className="p-1 rounded transition-colors hover:bg-[var(--color-surface)] disabled:opacity-30"
            style={{ color: 'var(--color-steel)' }}
            title="下一页"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 relative">
        {contentError ? (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-4"
            style={{
              backgroundColor: 'var(--color-surface)',
              left: outlineOpen ? 288 : 0,
              width: outlineOpen ? 'calc(100% - 288px)' : '100%',
            }}
          >
            <FileQuestion size={48} style={{ color: 'var(--color-muted)', opacity: 0.5 }} />
            <div className="text-center">
              <p className="text-body-md-medium mb-1" style={{ color: 'var(--color-ink)' }}>教材内容加载失败</p>
              <p className="text-caption" style={{ color: 'var(--color-steel)' }}>{contentError}</p>
            </div>
            <button
              onClick={() => navigate(ROUTES.LEARNING_HUB)}
              className="btn-primary text-caption-bold mt-2"
            >
              返回学习资源
            </button>
          </div>
        ) : (
          <>
            {contentLoading && (
              <div
                className="absolute flex items-center justify-center z-10"
                style={{
                  top: 0,
                  left: outlineOpen ? 288 : 0,
                  width: outlineOpen ? 'calc(100% - 288px)' : '100%',
                  height: '100%',
                  backgroundColor: 'var(--color-surface)',
                }}
              >
                <span className="text-caption" style={{ color: 'var(--color-stone)' }}>正在加载教材内容…</span>
              </div>
            )}
            <HtmlTextbookViewer
              key={subject}
              ref={htmlViewerRef}
              subject={subject}
              initialPage={targetPage}
              initialSectionId={nodeId || undefined}
              onLoad={handleContentLoad}
              onError={handleContentError}
              onPageChange={handlePageChange}
              style={{
                position: 'absolute',
                top: 0,
                left: outlineOpen ? 288 : 0,
                width: outlineOpen ? 'calc(100% - 288px)' : '100%',
                height: '100%',
              }}
            />

            <footer
              onMouseEnter={handleFooterEnter}
              onMouseLeave={handleFooterLeave}
              className={`absolute z-20 transition-transform duration-200 flex items-center justify-between px-6 py-2.5 border-t backdrop-blur-md shadow-sm ${
                uiHover === 'bottom' ? 'translate-y-0' : 'translate-y-full'
              }`}
              style={{
                bottom: 0,
                left: outlineOpen ? 288 : 0,
                width: outlineOpen ? 'calc(100% - 288px)' : '100%',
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
          </>
        )}

        {outlineOpen && (
          <ChapterOutlineDrawer
            subject={subject}
            activeNodeId={nodeId}
            onClose={() => setOutlineOpen(false)}
            onNodeSelect={onNodeChange}
          />
        )}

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
