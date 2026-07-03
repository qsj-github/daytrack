import { useEffect, useState, useRef, useCallback } from 'react';
import { Play, ChevronLeft, ChevronRight, BookOpen, List, PanelLeft } from 'lucide-react';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getChapters, getChapterTitle, findChapterById, getNodePdfLocation, getPdfUrl } from '@/data/textbook/chapterTree';
import { toSubjectName } from '@/services/subjectConstants';
import { ChapterMaterialsDrawer } from './ChapterMaterialsDrawer';
import { ChapterOutlineDrawer } from './ChapterOutlineDrawer';

interface Props {
  subject: string;
  nodeId: string | null;
  onPractice: (nodeId: string, questionIds: string[]) => void;
  onQA: () => void;
  onSubjectChange: (newSubject: string) => void;
}

export function TextbookReader({ subject, nodeId, onPractice, onQA, onSubjectChange }: Props) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { markAsReading, markAsCompletedIfEligible } = useTextbookStore();

  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  // 浮动 UI 显示状态：鼠标移到顶部/底部 80px 内时触发对应区域显示
  const [uiHover, setUiHover] = useState<'top' | 'bottom' | null>(null);

  const readTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLElement>(null);
  // 大纲面板延迟关闭计时器（hover 离开触发区/面板后延迟收起，避免鼠标移动误触）
  const outlineCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearOutlineCloseTimer = useCallback(() => {
    if (outlineCloseTimerRef.current) {
      clearTimeout(outlineCloseTimerRef.current);
      outlineCloseTimerRef.current = null;
    }
  }, []);

  const scheduleOutlineClose = useCallback((delayMs: number) => {
    clearOutlineCloseTimer();
    outlineCloseTimerRef.current = setTimeout(() => {
      setOutlineOpen(false);
    }, delayMs);
  }, [clearOutlineCloseTimer]);

  // hover 左侧边缘触发区：进入即打开大纲（清除任何待关闭计时）
  const handleTriggerEnter = useCallback(() => {
    clearOutlineCloseTimer();
    setOutlineOpen(true);
  }, [clearOutlineCloseTimer]);

  // 离开触发区：延迟关闭，给鼠标移入面板留出时间
  const handleTriggerLeave = useCallback(() => {
    scheduleOutlineClose(400);
  }, [scheduleOutlineClose]);

  // 面板内 hover：保持打开
  const handleOutlineEnter = useCallback(() => {
    clearOutlineCloseTimer();
  }, [clearOutlineCloseTimer]);

  // 离开面板：延迟关闭
  const handleOutlineLeave = useCallback(() => {
    scheduleOutlineClose(400);
  }, [scheduleOutlineClose]);

  const toggleOutline = useCallback(() => {
    clearOutlineCloseTimer();
    setOutlineOpen(prev => !prev);
  }, [clearOutlineCloseTimer]);

  // 鼠标移动检测：根据 Y 坐标判断是否显示顶部/底部浮动条
  // 不阻挡 iframe 内 PDF.js 的点击交互（mousemove 事件不影响点击）
  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localY = e.clientY - rect.top;
    const h = rect.height;
    if (localY < 80) setUiHover('top');
    else if (localY > h - 80) setUiHover('bottom');
    else setUiHover(null);
  };

  // 当前章节对应的 PDF 位置（pdfIndex + page）
  const pdfLocation = nodeId ? getNodePdfLocation(subject, nodeId) : undefined;
  // 获取 PDF URL
  const pdfUrl = getPdfUrl(subject);
  const targetPage = pdfLocation?.page;
  // PDF.js 官方 viewer 的 iframe src（章节联动通过 #page=N，大纲默认打开）
  const viewerSrc = `/pdfjs-viewer/web/viewer.html?file=${encodeURIComponent(pdfUrl)}#page=${targetPage ?? 1}&zoom=auto&pagemode=bookmarks`;

  // 加载章节关联的题目 ID（练习功能）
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

  // 阅读计时器：每 5s 累加 + 写进度
  useEffect(() => {
    if (!nodeId || !currentUser) return;
    readTimerRef.current = setInterval(() => {
      markAsReading(currentUser.id, subject, nodeId);
    }, 5000);
    return () => {
      if (readTimerRef.current) clearInterval(readTimerRef.current);
    };
  }, [nodeId, currentUser, subject, markAsReading]);

  // 离开页面时尝试标记完成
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

  // 上/下章导航（基于当前科目的章节列表）
  const chapters = getChapters(subject);
  const currentIndex = nodeId ? chapters.findIndex((c) => c.id === nodeId) : -1;
  const prevNode = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextNode = currentIndex >= 0 && currentIndex < chapters.length - 1
    ? chapters[currentIndex + 1]
    : null;

  const currentChapter = nodeId ? findChapterById(subject, nodeId) : null;
  // 章节路径：「第N章 章名 / N.M 节名」
  const chapterPath = currentChapter
    ? `${getChapterTitle(subject, currentChapter.chapterNum)} / ${currentChapter.section} ${currentChapter.sectionName}`
    : '';

  // 空状态：未选章节
  if (!nodeId) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center gap-3"
        style={{ color: 'var(--color-stone)' }}
      >
        <BookOpen size={48} style={{ opacity: 0.4 }} />
        <p className="text-body-md">请从左侧大纲选择章节开始学习</p>
        <button
          onClick={() => setOutlineOpen(true)}
          className="mt-1 pixel-btn pixel-btn-primary"
          style={{ fontSize: 12, padding: '6px 14px' }}
        >
          <List size={13} /> 打开章节目录
        </button>
        {outlineOpen && (
          <ChapterOutlineDrawer
            subject={subject}
            activeNodeId={null}
            onClose={() => setOutlineOpen(false)}
            onSubjectChange={onSubjectChange}
          />
        )}
      </div>
    );
  }

  return (
    <main
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="flex-1 relative overflow-hidden"
    >
      {/* PDF 查看器：占满整个容器，最大化阅读区域 */}
      <iframe
        src={viewerSrc}
        className="absolute inset-0 w-full h-full border-0"
        title="教材阅读器"
        allow="fullscreen"
      />

      {/* 左侧边缘 hover 触发区：宽 12px，默认极淡竖线，hover 时主色高亮唤出大纲 */}
      {!outlineOpen && (
        <div
          onMouseEnter={handleTriggerEnter}
          onMouseLeave={handleTriggerLeave}
          className="absolute top-0 bottom-0 left-0 z-20 flex items-center justify-center cursor-pointer group"
          style={{ width: 12 }}
        >
          <div
            className="absolute inset-y-0 left-0 w-[2px] transition-all group-hover:w-[3px]"
            style={{ backgroundColor: 'var(--color-hairline-soft)' }}
          />
          <div
            className="absolute inset-y-0 left-0 w-[3px] opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ backgroundColor: 'var(--color-primary)' }}
          />
          <PanelLeft
            size={11}
            className="opacity-0 group-hover:opacity-70 transition-opacity"
            style={{ color: 'var(--color-primary)' }}
          />
        </div>
      )}

      {/* 章节大纲滑出面板 */}
      {outlineOpen && (
        <div onMouseEnter={handleOutlineEnter} onMouseLeave={handleOutlineLeave}>
          <ChapterOutlineDrawer
            subject={subject}
            activeNodeId={nodeId}
            onClose={() => {
              clearOutlineCloseTimer();
              setOutlineOpen(false);
            }}
            onSubjectChange={onSubjectChange}
          />
        </div>
      )}

      {/* 浮动顶部条：默认滑出视口，鼠标移到顶部 80px 内或悬停时滑入 */}
      <header
        onMouseEnter={() => setUiHover('top')}
        className={`absolute top-0 left-0 right-0 z-30 transition-transform duration-200 flex items-center justify-between px-4 py-2 border-b backdrop-blur-md shadow-sm ${
          uiHover === 'top' ? 'translate-y-0' : '-translate-y-full'
        }`}
        style={{
          borderColor: 'var(--color-hairline)',
          backgroundColor: 'var(--color-canvas)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={toggleOutline}
            aria-label="切换章节目录"
            title="章节目录"
            className="flex items-center gap-1 px-2 py-1 rounded-sm transition-colors hover:bg-[var(--color-surface)]"
            style={{
              backgroundColor: outlineOpen ? 'var(--color-primary-light)' : 'transparent',
              color: outlineOpen ? 'var(--color-primary)' : 'var(--color-steel)',
            }}
          >
            <List size={15} />
          </button>
          <button
            onClick={() => prevNode && useTextbookStore.getState().setActiveNodeId(prevNode.id)}
            disabled={!prevNode}
            aria-label="上一节"
            title="上一节"
            className="flex items-center gap-0.5 text-caption transition-opacity hover:opacity-80 disabled:opacity-30"
            style={{ color: 'var(--color-steel)' }}
          >
            <ChevronLeft size={15} />
          </button>
          <span
            className="text-caption truncate flex-1"
            style={{ color: 'var(--color-ink)' }}
            title={chapterPath}
          >
            <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {toSubjectName(subject)}
            </span>
            <span style={{ color: 'var(--color-stone)', margin: '0 4px' }}>/</span>
            <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              第{currentChapter?.chapterNum}章
            </span>
            <span style={{ color: 'var(--color-stone)', margin: '0 4px' }}>/</span>
            {currentChapter?.section} {currentChapter?.sectionName}
          </span>
          <button
            onClick={() => nextNode && useTextbookStore.getState().setActiveNodeId(nextNode.id)}
            disabled={!nextNode}
            aria-label="下一节"
            title="下一节"
            className="flex items-center gap-0.5 text-caption transition-opacity hover:opacity-80 disabled:opacity-30"
            style={{ color: 'var(--color-steel)' }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </header>

      {/* 浮动底部条：默认滑出视口，鼠标移到底部 80px 内或悬停时滑入 */}
      <footer
        onMouseEnter={() => setUiHover('bottom')}
        className={`absolute bottom-0 left-0 right-0 z-20 transition-transform duration-200 flex items-center justify-between px-6 py-2.5 border-t backdrop-blur-md shadow-sm ${
          uiHover === 'bottom' ? 'translate-y-0' : 'translate-y-full'
        }`}
        style={{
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
          <button onClick={onQA} className="btn-secondary text-caption-bold">
            本节问答
          </button>
          <button
            onClick={() => setMaterialsOpen(true)}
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
          subject={subject}
          nodeId={nodeId}
          onClose={() => setMaterialsOpen(false)}
        />
      )}
    </main>
  );
}
