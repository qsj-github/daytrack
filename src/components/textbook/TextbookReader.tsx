import { useEffect, useState, useRef } from 'react';
import { Play, ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { DATA_STRUCTURES_CHAPTERS, findChapterById, getNodePdfLocation, getPdfUrlByIndex } from '@/data/textbook/chapterTree';
import { ChapterMaterialsDrawer } from './ChapterMaterialsDrawer';

interface Props {
  subject: string;
  nodeId: string | null;
  onPractice: (nodeId: string, questionIds: string[]) => void;
  onQA: () => void;
}

export function TextbookReader({ subject, nodeId, onPractice, onQA }: Props) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { markAsReading, markAsCompletedIfEligible } = useTextbookStore();

  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  // 浮动 UI 显示状态：鼠标移到顶部/底部 80px 内时触发对应区域显示
  const [uiHover, setUiHover] = useState<'top' | 'bottom' | null>(null);

  const readTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLElement>(null);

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
  const pdfLocation = nodeId ? getNodePdfLocation(nodeId) : undefined;
  // 根据 pdfIndex 获取 PDF URL（支持多 PDF 文件切换）
  const pdfUrl = pdfLocation ? getPdfUrlByIndex(pdfLocation.pdfIndex, subject) : '/data/textbooks/数据结构.pdf';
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

  // 上/下章导航
  const currentIndex = nodeId ? DATA_STRUCTURES_CHAPTERS.findIndex((c) => c.id === nodeId) : -1;
  const prevNode = currentIndex > 0 ? DATA_STRUCTURES_CHAPTERS[currentIndex - 1] : null;
  const nextNode = currentIndex >= 0 && currentIndex < DATA_STRUCTURES_CHAPTERS.length - 1
    ? DATA_STRUCTURES_CHAPTERS[currentIndex + 1]
    : null;

  const currentChapter = nodeId ? findChapterById(nodeId) : null;

  // 空状态：未选章节
  if (!nodeId) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center gap-3"
        style={{ color: 'var(--color-stone)' }}
      >
        <BookOpen size={48} style={{ opacity: 0.4 }} />
        <p className="text-body-md">请选择左侧章节开始学习</p>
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

      {/* 浮动顶部条：默认滑出视口，鼠标移到顶部 80px 内或悬停时滑入 */}
      <header
        onMouseEnter={() => setUiHover('top')}
        className={`absolute top-0 left-0 right-0 z-20 transition-transform duration-200 flex items-center justify-between px-6 py-2.5 border-b backdrop-blur-md shadow-sm ${
          uiHover === 'top' ? 'translate-y-0' : '-translate-y-full'
        }`}
        style={{
          borderColor: 'var(--color-hairline)',
          backgroundColor: 'var(--color-canvas)',
        }}
      >
        <button
          onClick={() => prevNode && useTextbookStore.getState().setActiveNodeId(prevNode.id)}
          disabled={!prevNode}
          className="flex items-center gap-1 text-caption transition-opacity hover:opacity-80 disabled:opacity-30"
          style={{ color: 'var(--color-steel)' }}
        >
          <ChevronLeft size={16} /> 上一节
        </button>
        <span className="text-body-sm-medium truncate mx-4" style={{ color: 'var(--color-ink)' }}>
          {currentChapter?.section} {currentChapter?.sectionName}
        </span>
        <button
          onClick={() => nextNode && useTextbookStore.getState().setActiveNodeId(nextNode.id)}
          disabled={!nextNode}
          className="flex items-center gap-1 text-caption transition-opacity hover:opacity-80 disabled:opacity-30"
          style={{ color: 'var(--color-steel)' }}
        >
          下一节 <ChevronRight size={16} />
        </button>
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
