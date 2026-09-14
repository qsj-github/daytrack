import { useState, useRef, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize, Minus } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { cn } from '../utils/cn';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).href;

interface PdfViewerPanelProps {
  /** PDF 字节数据（与 url 二选一） */
  data?: Uint8Array;
  /** PDF 文件 URL（与 data 二选一，适合大文件流式加载） */
  url?: string;
  className?: string;
  /** 初始页码 */
  initialPage?: number;
  /** 外部控制的页码（变化时跳转，用于章节联动） */
  page?: number;
  /** 当前页码变化回调（供批注等外部功能跟踪阅读位置） */
  onPageChange?: (page: number) => void;
}

const DEFAULT_SCALE = 1.2;

export function PdfViewerPanel({ data, url, className, initialPage, page, onPageChange }: PdfViewerPanelProps) {
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(initialPage || 1);
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [fitMode, setFitMode] = useState<'width' | 'page'>('width');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageInput, setPageInput] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderingRef = useRef(false);
  // 最新 onPageChange 回调 —— 避免依赖项变化导致的通知重复触发
  const onPageChangeRef = useRef<typeof onPageChange>(onPageChange);
  onPageChangeRef.current = onPageChange;

  // Load PDF document (支持 url 或 data 两种加载方式)
  useEffect(() => {
    let cancelled = false;
    const loadPdf = async () => {
      try {
        setLoading(true);
        setError(null);
        let loadingTask;
        if (url) {
          // 用 fetch 预下载为 ArrayBuffer，绕过 pdfjs 内部流式读取（部分内嵌浏览器/环境不支持）
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`PDF 加载失败: HTTP ${resp.status}`);
          const buf = new Uint8Array(await resp.arrayBuffer());
          // isEvalSupported=false：禁用字体编译的 eval/Function 路径（纵深防御 CVE-2024-4367 类注入）
          loadingTask = pdfjsLib.getDocument({ data: buf, isEvalSupported: false });
        } else {
          if (!data) throw new Error('PDF 加载失败: 缺少 data 或 url 参数');
          loadingTask = pdfjsLib.getDocument({ data: data.slice(0), isEvalSupported: false });
        }
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        pdfRef.current = pdf;
        setTotalPages(pdf.numPages);
        setCurrentPage(initialPage || 1);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'PDF 加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadPdf();
    return () => { cancelled = true; };
  }, [data, url, initialPage]);

  // 外部 page 变化时跳转（章节联动）
  useEffect(() => {
    if (page && page !== currentPage && page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, totalPages]);

  // Render current page
  const renderPage = useCallback(async (pageNum: number, targetScale: number) => {
    const pdf = pdfRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || renderingRef.current) return;

    renderingRef.current = true;
    try {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: targetScale });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // High-DPI support
      const dpr = window.devicePixelRatio || 1;
      canvas.width = viewport.width * dpr;
      canvas.height = viewport.height * dpr;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ctx.scale(dpr, dpr);

      await page.render({ canvasContext: ctx, viewport }).promise;
    } catch (err) {
      console.error('Render page error:', err);
    } finally {
      renderingRef.current = false;
    }
  }, []);

  // Fit mode calculation
  useEffect(() => {
    if (!containerRef.current || !pdfRef.current || fitMode !== 'width') return;
    const containerWidth = containerRef.current.clientWidth - 32; // padding
    pdfRef.current.getPage(currentPage).then(page => {
      const viewport = page.getViewport({ scale: 1 });
      const fitScale = containerWidth / viewport.width;
      setScale(fitScale);
    });
  }, [currentPage, fitMode, totalPages]);

  // Render on page or scale change
  useEffect(() => {
    if (currentPage > 0 && totalPages > 0) {
      renderPage(currentPage, scale);
    }
  }, [currentPage, scale, renderPage, totalPages]);

  // Notify parent of current page (for annotations etc.)
  useEffect(() => {
    onPageChangeRef.current?.(currentPage);
  }, [currentPage]);

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage(p => Math.max(1, p - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage(p => Math.min(totalPages, p + 1));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [totalPages]);

  const zoomIn = () => {
    setFitMode('page');
    setScale(s => Math.min(5, s + 0.25));
  };

  const zoomOut = () => {
    setFitMode('page');
    setScale(s => Math.max(0.3, s - 0.25));
  };

  const fitWidth = () => {
    setFitMode('width');
  };

  const fitPage = () => {
    if (!containerRef.current || !pdfRef.current) return;
    const containerHeight = containerRef.current.clientHeight - 80;
    pdfRef.current.getPage(currentPage).then(page => {
      const viewport = page.getViewport({ scale: 1 });
      const fitScale = containerHeight / viewport.height;
      setFitMode('page');
      setScale(fitScale);
    });
  };

  const handlePageInputSubmit = () => {
    const num = parseInt(pageInput, 10);
    if (num >= 1 && num <= totalPages) {
      setCurrentPage(num);
    }
    setPageInput('');
  };

  if (loading) {
    return (
      <div className={cn('flex items-center justify-center h-full text-gray-400', className)}>
        <div className="flex flex-col items-center gap-2">
          <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">PDF 加载中...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn('flex items-center justify-center h-full text-red-400', className)}>
        <span className="text-sm">{error}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
        {/* Page navigation */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft size={16} />
          </button>

          <div className="flex items-center gap-1 text-sm">
            {pageInput !== '' ? (
              <input
                type="text"
                value={pageInput}
                onChange={e => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
                onBlur={handlePageInputSubmit}
                onKeyDown={e => { if (e.key === 'Enter') handlePageInputSubmit(); }}
                className="w-10 text-center px-1 py-0.5 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-primary-500"
                autoFocus
              />
            ) : (
              <button
                onClick={() => setPageInput(String(currentPage))}
                className="px-1.5 py-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-sm text-gray-700 dark:text-gray-300 font-medium min-w-[2rem] text-center"
              >
                {currentPage}
              </button>
            )}
            <span className="text-gray-400">/</span>
            <span className="text-sm text-gray-500">{totalPages}</span>
          </div>

          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={zoomOut}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            title="缩小"
          >
            <ZoomOut size={16} />
          </button>

          <span className="text-xs text-gray-500 min-w-[3rem] text-center font-medium">
            {Math.round(scale * 100)}%
          </span>

          <button
            onClick={zoomIn}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            title="放大"
          >
            <ZoomIn size={16} />
          </button>

          <div className="w-px h-4 bg-gray-200 dark:bg-gray-700 mx-1" />

          <button
            onClick={fitWidth}
            className={cn(
              'p-1.5 rounded-lg transition-colors',
              fitMode === 'width'
                ? 'text-primary-600 bg-primary-50 dark:bg-primary-900/20'
                : 'text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            )}
            title="适应宽度"
          >
            <Minus size={16} />
          </button>

          <button
            onClick={fitPage}
            className={cn(
              'p-1.5 rounded-lg transition-colors',
              fitMode === 'page'
                ? 'text-primary-600 bg-primary-50 dark:bg-primary-900/20'
                : 'text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
            )}
            title="适应页面"
          >
            <Maximize size={16} />
          </button>
        </div>
      </div>

      {/* Canvas area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto flex justify-center bg-gray-100 dark:bg-gray-950 p-4"
      >
        <canvas
          ref={canvasRef}
          className="shadow-lg rounded-sm"
        />
      </div>
    </div>
  );
}
