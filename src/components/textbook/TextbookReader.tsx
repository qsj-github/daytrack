import { useEffect, useState, useRef, useCallback } from 'react';
import { Play, ChevronLeft, ChevronRight, AlertCircle, BookOpen } from 'lucide-react';
import { textbookService } from '@/services/textbookService';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { DATA_STRUCTURES_CHAPTERS, findChapterById } from '@/data/textbook/chapterTree';
import { ChunkCard } from './ChunkCard';
import { ChapterMaterialsDrawer } from './ChapterMaterialsDrawer';
import type { TextbookChunk } from '@/types';

interface Props {
  subject: string;
  nodeId: string | null;
  onPractice: (nodeId: string, questionIds: string[]) => void;
  onQA: () => void;
}

export function TextbookReader({ subject, nodeId, onPractice, onQA }: Props) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { markAsReading, markAsCompletedIfEligible, upsertProgress } = useTextbookStore();

  const [chunks, setChunks] = useState<TextbookChunk[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreLoading, setLoadMoreLoading] = useState(false);
  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = useState(false);

  const requestIdRef = useRef(0);
  const readTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadChapter = useCallback(async (id: string) => {
    const currentId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setChunks([]);
    setHasMore(false);
    try {
      const res = await textbookService.getChapter(subject, id);
      // 竞态保护：旧请求结果丢弃
      if (currentId !== requestIdRef.current) return;
      setChunks(res.chunks);
      setTotal(res.total);
      setHasMore(res.has_more);
    } catch (err) {
      if (currentId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (currentId === requestIdRef.current) setLoading(false);
    }
  }, [subject]);

  useEffect(() => {
    if (!nodeId) return;
    loadChapter(nodeId);
  }, [nodeId, loadChapter]);

  // 加载章节关联的题目 ID（async，首次调用会构建缓存）
  useEffect(() => {
    if (!nodeId) {
      setQuestionIds([]);
      return;
    }
    let cancelled = false;
    textbookService.getQuestionIdsByNode(nodeId).then((ids) => {
      if (!cancelled) setQuestionIds(ids);
    }).catch(() => {
      if (!cancelled) setQuestionIds([]);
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
  // 注意：必须用 useTextbookStore.getState() 读最新 progress，
  // 不能用闭包里的 progress/readingMs —— 它们在 [nodeId] effect 创建时就被捕获，
  // 之后 markAsReading 累加的 readingMs 不会反映到闭包里，会导致永远过不了 60s 阈值。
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

  // 卸载时清理滚动防抖定时器，避免过期回调写入旧数据
  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);

  // 滚动防抖记录位置
  const handleScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    if (!nodeId || !currentUser) return;
    const el = e.currentTarget;
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      const pos = el.scrollHeight > 0 ? el.scrollTop / el.scrollHeight : 0;
      const id = `${currentUser.id}:${subject}:${nodeId}`;
      // 必须从 store 读最新 progress，不能用闭包里的——
      // markAsReading 每 5s 更新 readingMs，闭包里的 progress 会过时，
      // 用旧值 upsertProgress 会回退 readingMs（Dexie put 是完全覆盖）。
      const latest = useTextbookStore.getState().progress;
      const existing = latest.find((p) => p.id === id);
      if (existing) {
        upsertProgress({ ...existing, scrollPosition: pos, updatedAt: Date.now() });
      }
    }, 3000);
  }, [nodeId, currentUser, subject, upsertProgress]);

  const loadMore = async () => {
    if (!nodeId) return;
    setLoadMoreLoading(true);
    try {
      const res = await textbookService.getChapterMore(subject, nodeId, chunks.length);
      setChunks((prev) => [...prev, ...res.chunks]);
      setHasMore(res.has_more);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载更多失败');
    } finally {
      setLoadMoreLoading(false);
    }
  };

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

  // 加载状态：骨架屏
  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto space-y-3 animate-pulse">
          <div className="h-6 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '40%' }} />
          <div className="h-4 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '90%' }} />
          <div className="h-4 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '75%' }} />
          <div className="h-4 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '85%' }} />
        </div>
      </div>
    );
  }

  // 错误状态：rose tint 警告框 + 重试按钮
  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
        <div
          className="p-4 rounded-lg flex items-start gap-2 max-w-md"
          style={{
            backgroundColor: 'var(--card-tint-rose)',
            border: '1px solid var(--color-error)',
          }}
        >
          <AlertCircle size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--color-error)' }} />
          <div>
            <p className="text-body-sm-medium" style={{ color: 'var(--color-error)' }}>
              加载失败
            </p>
            <p className="text-caption mt-1" style={{ color: 'var(--color-ink)' }}>{error}</p>
          </div>
        </div>
        <button onClick={() => loadChapter(nodeId)} className="btn-secondary">
          重试
        </button>
      </div>
    );
  }

  // 空状态：章节无内容（教材 PDF 未解析到该章节，或内容缺失）
  if (chunks.length === 0) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center gap-3"
        style={{ color: 'var(--color-stone)' }}
      >
        <BookOpen size={48} style={{ opacity: 0.4 }} />
        <p className="text-body-md">本节教材内容正在录入中</p>
        <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
          教材 PDF 部分章节尚未完成解析，可先学习其他章节
        </p>
        {nextNode && (
          <button
            onClick={() => useTextbookStore.getState().setActiveNodeId(nextNode.id)}
            className="btn-secondary text-caption-bold mt-2"
          >
            跳到下一节 <ChevronRight size={14} />
          </button>
        )}
      </div>
    );
  }

  return (
    <main onScroll={handleScroll} className="flex-1 overflow-y-auto">
      {/* 顶部导航：上/下章 + 当前章节标题 */}
      <header
        className="sticky top-0 z-10 flex items-center justify-between px-6 py-3 border-b"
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
        <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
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

      {/* 内容区：card-base 容器 */}
      <article className="max-w-3xl mx-auto p-6 pb-24">
        {chunks.map((chunk) => (
          <ChunkCard key={chunk.id} chunk={chunk} />
        ))}
        {hasMore && (
          <button
            onClick={loadMore}
            disabled={loadMoreLoading}
            className="w-full mt-6 py-2 rounded-md text-caption-bold transition-all hover:opacity-80 disabled:opacity-50"
            style={{
              border: '1px solid var(--color-hairline-soft)',
              color: 'var(--color-steel)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {loadMoreLoading ? '加载中...' : `加载更多（共 ${total} 段）`}
          </button>
        )}
      </article>

      {/* 底部操作栏：本节问答 + 练习本章题目 */}
      <footer
        className="sticky bottom-0 border-t px-6 py-3 flex items-center justify-between"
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
