import { useEffect, useRef, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
// 使用 ?url 直接获取 worker 文件的 URL（Vite 会原样返回该 .mjs 文件）
// 比 ?worker 更稳定：避免 Vite 把 ESM worker 重新打包时出现 SyntaxError
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// 设置 workerSrc（只需一次）—— pdfjs 会自动 new Worker(workerSrc)
let workerInitialized = false;
function ensureWorker() {
  if (workerInitialized) return;
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  workerInitialized = true;
}

export interface PdfCanvasViewerHandle {
  /** 跳转到指定页码（1-based） */
  goToPage: (page: number) => void;
  /** 获取总页数 */
  getNumPages: () => number;
}

interface Props {
  pdfUrl: string;
  initialPage?: number;
  onError?: (msg: string) => void;
  onLoad?: (numPages: number) => void;
  style?: React.CSSProperties;
}

/**
 * PDF 渲染器（基于 pdfjs-dist + Canvas）
 *
 * 设计要点：
 * 1. useEffect 内部用 setTimeout 延迟 50ms 启动加载，避开 React StrictMode 双挂载
 *    （StrictMode 在 dev 模式下 mount → unmount → mount，第一次的 useEffect 会被
 *    cleanup 取消，但是 PDF.js 的 renderTask 被 cancel 后会影响后续渲染）
 * 2. 渲染前先 cancel 上一次的 RenderTask，避免并发渲染冲突
 * 3. cleanup 时取消 RenderTask 并销毁 doc
 */
export const PdfCanvasViewer = forwardRef<PdfCanvasViewerHandle, Props>(function PdfCanvasViewer(
  { pdfUrl, initialPage = 1, onError, onLoad, style },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [scale, setScale] = useState(1.2);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const currentRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  /**
   * 渲染指定页到 canvas
   * 关键：每次渲染前先取消上一次的 RenderTask，避免并发渲染冲突
   */
  const renderPage = useCallback(async (pageNum: number, renderScale: number) => {
    const pdfDoc = pdfDocRef.current;
    const container = containerRef.current;
    if (!pdfDoc || !container) return;
    if (pageNum < 1 || pageNum > pdfDoc.numPages) return;

    // 取消上一次的渲染任务（如果有）
    if (currentRenderTaskRef.current) {
      try { currentRenderTaskRef.current.cancel(); } catch { /* ignore */ }
      currentRenderTaskRef.current = null;
    }

    try {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建 canvas 2d 上下文');

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      canvas.dataset.pageNumber = String(pageNum);
      ctx.scale(dpr, dpr);

      container.innerHTML = '';
      container.appendChild(canvas);

      const renderTask = page.render({ canvasContext: ctx, viewport });
      currentRenderTaskRef.current = renderTask;
      await renderTask.promise;
      currentRenderTaskRef.current = null;
      setCurrentPage(pageNum);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      // Rendering cancelled 是正常的（取消上一次渲染），不当作错误
      if (/cancelled/i.test(msg)) return;
      console.error(`[PdfCanvasViewer renderPage ${pageNum}] error:`, msg);
      setError('渲染失败: ' + msg);
      onError?.('渲染失败: ' + msg);
    }
  }, [onError]);

  // 加载 PDF（仅在 pdfUrl 变化时）
  // 用 setTimeout 延迟 50ms 启动，避开 StrictMode 双挂载
  useEffect(() => {
    if (!pdfUrl) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    ensureWorker();
    setLoading(true);
    setError(null);
    setNumPages(0);

    // 清理上一次的状态
    if (currentRenderTaskRef.current) {
      try { currentRenderTaskRef.current.cancel(); } catch { /* ignore */ }
      currentRenderTaskRef.current = null;
    }
    if (pdfDocRef.current) {
      try { pdfDocRef.current.destroy(); } catch { /* ignore */ }
      pdfDocRef.current = null;
    }

    timer = setTimeout(() => {
      if (cancelled) return;
      (async () => {
        try {
          const resp = await fetch(pdfUrl);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const buf = new Uint8Array(await resp.arrayBuffer());
          if (cancelled) return;

          const doc = await pdfjsLib.getDocument({ data: buf }).promise;
          if (cancelled) {
            doc.destroy();
            return;
          }
          pdfDocRef.current = doc;
          setNumPages(doc.numPages);
          setLoading(false);
          await renderPage(initialPage, scale);
          if (!cancelled) {
            onLoad?.(doc.numPages);
          }
        } catch (e: unknown) {
          if (cancelled) return;
          const msg = e instanceof Error ? e.message : String(e);
          console.error('[PdfCanvasViewer] load error:', msg);
          setError('加载失败: ' + msg);
          onError?.('加载失败: ' + msg);
          setLoading(false);
        }
      })();
    }, 50);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (currentRenderTaskRef.current) {
        try { currentRenderTaskRef.current.cancel(); } catch { /* ignore */ }
        currentRenderTaskRef.current = null;
      }
      if (pdfDocRef.current) {
        try { pdfDocRef.current.destroy(); } catch { /* ignore */ }
        pdfDocRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUrl]);

  // 缩放变化时重新渲染当前页
  useEffect(() => {
    if (!pdfDocRef.current || loading) return;
    renderPage(currentPage, scale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale]);

  useImperativeHandle(ref, () => ({
    goToPage: (page: number) => {
      if (!pdfDocRef.current) return;
      if (page < 1 || page > pdfDocRef.current.numPages) return;
      renderPage(page, scale);
    },
    getNumPages: () => pdfDocRef.current?.numPages ?? 0,
  }), [renderPage, scale]);

  const goToPrev = useCallback(() => {
    if (currentPage > 1) renderPage(currentPage - 1, scale);
  }, [currentPage, scale, renderPage]);

  const goToNext = useCallback(() => {
    if (currentPage < numPages) renderPage(currentPage + 1, scale);
  }, [currentPage, numPages, scale, renderPage]);

  const handlePageInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const n = parseInt(e.target.value, 10);
    if (!isNaN(n) && n >= 1 && n <= numPages) renderPage(n, scale);
  }, [numPages, scale, renderPage]);

  return (
    <div className="flex flex-col h-full w-full" style={{ background: '#525659', ...style }}>
      {/* 工具栏 */}
      <div
        className="flex items-center gap-2 px-3 py-1.5 text-white text-xs flex-shrink-0"
        style={{ background: '#323639', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }}
      >
        <button
          onClick={goToPrev}
          disabled={currentPage <= 1}
          style={toolbarBtnStyle}
        >◀</button>
        <span className="flex items-center gap-1">
          <input
            type="text"
            value={currentPage}
            onChange={handlePageInput}
            style={{
              width: 40, textAlign: 'center', padding: '3px 4px',
              border: '1px solid #5a5f64', borderRadius: 3,
              background: '#4a4f54', color: '#fff', fontSize: 12,
            }}
          />
          <span>/ {numPages}</span>
        </span>
        <button
          onClick={goToNext}
          disabled={currentPage >= numPages}
          style={toolbarBtnStyle}
        >▶</button>
        <span style={{ width: 1, height: 20, background: '#5a5f64', margin: '0 4px' }} />
        <button
          onClick={() => setScale(s => Math.max(0.3, s - 0.2))}
          style={toolbarBtnStyle}
        >−</button>
        <span style={{ minWidth: 42, textAlign: 'center' }}>{Math.round(scale * 100)}%</span>
        <button
          onClick={() => setScale(s => Math.min(3, s + 0.2))}
          style={toolbarBtnStyle}
        >+</button>
      </div>

      {/* PDF 渲染区 */}
      <div className="flex-1 min-h-0 overflow-auto" style={{ background: '#525659' }}>
        {loading && (
          <div style={{ color: '#ccc', textAlign: 'center', padding: 40 }}>加载中...</div>
        )}
        {error && (
          <div style={{ color: '#ff6b6b', textAlign: 'center', padding: 40 }}>{error}</div>
        )}
        <div
          ref={containerRef}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '20px 0',
            minHeight: '100%',
          }}
        />
      </div>
    </div>
  );
});

const toolbarBtnStyle: React.CSSProperties = {
  background: '#4a4f54',
  color: '#fff',
  border: 'none',
  borderRadius: 3,
  padding: '5px 10px',
  cursor: 'pointer',
  fontSize: 12,
};
