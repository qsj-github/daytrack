import { useState, useMemo, useCallback } from 'react';
import {
  Search, Filter,
  Download, RotateCcw, Square, CheckSquare, Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import WrongRecordCard from '@/components/WrongRecordCard';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { getQuestionById } from '@/data/questions';
import { isChoiceLike } from '@/utils/answerCheck';
import type { PracticeRecord } from '@/types';

interface Props {
  allRecords: PracticeRecord[];
  genesByRecordId: Map<string, { id: string; category: string }[]>;
  onStartRedoByIds: (records: PracticeRecord[]) => void;
  onExportJSON: () => void;
  initialFilter?: string;
  onAskTutor: (questionId: string) => void;
}

const MASTERY_FILTERS: { key: string; label: string; color: string }[] = [
  { key: 'all', label: '全部', color: 'var(--color-ink)' },
  { key: 'stubborn', label: '顽固', color: 'var(--color-error)' },
  { key: 'failing', label: '薄弱', color: 'var(--color-error)' },
  { key: 'struggling', label: '吃力', color: '#F59E0B' },
  { key: 'learning', label: '学习中', color: '#F59E0B' },
  { key: 'mastered', label: '已掌握', color: 'var(--color-success)' },
];

export default function SearchManageView({
  allRecords,
  genesByRecordId,
  onStartRedoByIds,
  onExportJSON,
  initialFilter,
  onAskTutor,
}: Props) {
  const { plans } = useWrongNoteStore();
  const [query, setQuery] = useState('');
  const [masteryFilter, setMasteryFilter] = useState(initialFilter ?? 'all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // 诊断失败自动入重试队列;此处对"选择型题但无错因标签"的记录提供手动重试入口
  const handleRetryDiagnosis = useCallback(async (record: PracticeRecord) => {
    setRetryingId(record.id);
    try {
      await useWrongNoteStore.getState().processWrongAnswer(record);
    } finally {
      setRetryingId(null);
    }
  }, []);

  // 删除走 store 事务(记录+错因+计划联动),成功后 toast 提供 6s 内撤销入口
  const handleDeleteRecord = useCallback(async (record: PracticeRecord) => {
    try {
      await useWrongNoteStore.getState().deleteRecord(record.id);
      toast(
        (t) => (
          <span className="flex items-center gap-3">
            已删除 1 条错题记录
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  try {
                    const ok = await useWrongNoteStore.getState().undoDelete();
                    if (!ok) toast.error('撤销失败：删除快照已失效');
                  } catch {
                    toast.error('撤销失败，请稍后重试');
                  }
                })();
                toast.dismiss(t.id);
              }}
              className="font-medium underline underline-offset-2"
              style={{ color: 'var(--color-primary)' }}
            >
              撤销
            </button>
          </span>
        ),
        { duration: 6000 },
      );
    } catch {
      toast.error('删除失败，请稍后重试');
    }
  }, []);

  // 过滤 + 搜索
  const filteredRecords = useMemo(() => {
    return allRecords.filter(r => {
      // 掌握度过滤
      if (masteryFilter !== 'all') {
        const plan = plans.find(p => p.recordIds.includes(r.id));
        const level = deriveMasteryLevel(r, plan);
        if (masteryFilter === 'stubborn') {
          if (!(r.sm2Interval !== undefined && r.sm2Interval <= 3)) return false;
        } else if (level !== masteryFilter) {
          return false;
        }
      }
      // 搜索
      if (query.trim()) {
        const q = query.toLowerCase();
        const title = (getQuestionById(r.questionId)?.question ?? '').toLowerCase();
        const subject = (r.subject ?? '').toLowerCase();
        const qid = r.questionId.toLowerCase();
        if (!title.includes(q) && !subject.includes(q) && !qid.includes(q)) return false;
      }
      return true;
    });
  }, [allRecords, masteryFilter, query, plans]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    // “全选”需满足：至少一条筛选记录，且每条记录都在 selectedIds 中
    const allSelected = filteredRecords.length > 0 &&
      filteredRecords.every(r => selectedIds.has(r.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRecords.map(r => r.id)));
    }
  }, [selectedIds, filteredRecords]);

  // 按科目分组
  const grouped = useMemo(() => {
    const map = new Map<string, PracticeRecord[]>();
    filteredRecords.forEach(r => {
      const s = r.subject ?? '未分类';
      let items = map.get(s);
      if (!items) {
        items = [];
        map.set(s, items);
      }
      items.push(r);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredRecords]);

  return (
    <div className="flex gap-4 min-h-[600px]">
      {/* ====== 左侧：筛选面板 ====== */}
      <div className="w-52 shrink-0 flex flex-col gap-3">
        {/* 搜索框 */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--color-muted)' }}
          />
          <input
            type="text"
            placeholder="搜索题目…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 rounded-lg text-sm outline-none transition-all"
            style={{
              background: 'var(--color-surface)',
              color: 'var(--color-ink)',
              border: '1px solid var(--color-hairline)',
            }}
          />
        </div>

        {/* 掌握度筛选 */}
        <div className="card-base p-3">
          <div className="flex items-center gap-1.5 mb-2">
            <Filter size={14} style={{ color: 'var(--color-steel)' }} />
            <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>掌握度</span>
          </div>
          <div className="flex flex-col gap-1">
            {MASTERY_FILTERS.map(f => (
              <button
                key={f.key}
                onClick={() => setMasteryFilter(f.key)}
                className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs font-medium transition-all text-left"
                style={{
                  background: masteryFilter === f.key ? 'var(--color-surface)' : 'transparent',
                  color: masteryFilter === f.key ? f.color : 'var(--color-steel)',
                  fontWeight: masteryFilter === f.key ? 600 : 400,
                }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: f.color, opacity: masteryFilter === f.key ? 1 : 0.4 }}
                />
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* 批量操作 */}
        <div className="card-base p-3 flex flex-col gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
            批量操作
          </span>
          <button
            onClick={toggleAll}
            className="flex items-center gap-2 text-xs px-2 py-1.5 rounded-md transition-colors"
            style={{ color: 'var(--color-steel)', background: 'var(--color-surface)' }}
          >
            {selectedIds.size === filteredRecords.length ? (
              <CheckSquare size={14} />
            ) : (
              <Square size={14} />
            )}
            {selectedIds.size === filteredRecords.length ? '取消全选' : '全选'}
          </button>
          {selectedIds.size > 0 && (
            <button
              onClick={() => onStartRedoByIds(filteredRecords.filter(r => selectedIds.has(r.id)))}
              className="flex items-center gap-2 text-xs px-2 py-1.5 rounded-md font-medium transition-colors"
              style={{
                background: 'var(--color-primary)',
                color: '#FFF',
              }}
            >
              <RotateCcw size={14} />
              重做选中 ({selectedIds.size})
            </button>
          )}
          <button
            onClick={onExportJSON}
            className="flex items-center gap-2 text-xs px-2 py-1.5 rounded-md transition-colors"
            style={{ color: 'var(--color-steel)', background: 'var(--color-surface)' }}
          >
            <Download size={14} />
            导出 JSON
          </button>
        </div>

        {/* 统计 */}
        <div className="text-xs px-1" style={{ color: 'var(--color-muted)' }}>
          共 {filteredRecords.length} / {allRecords.length} 条
        </div>
      </div>

      {/* ====== 右侧：题目列表 ====== */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">
        {grouped.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <Search size={32} style={{ color: 'var(--color-muted)', opacity: 0.4 }} />
            <p className="text-sm mt-3" style={{ color: 'var(--color-steel)' }}>没有匹配的错题</p>
          </div>
        ) : (
          grouped.map(([subject, records]) => (
            <div key={subject}>
              {/* 科目分组头 */}
              <div className="flex items-center gap-2 mb-2 px-1">
                <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
                  {subject}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                  style={{ background: 'var(--color-surface)', color: 'var(--color-steel)' }}
                >
                  {records.length}
                </span>
              </div>

              {/* 题目列表 */}
              <div className="flex flex-col gap-2">
                {records.map(r => {
                  const plan = plans.find(p => p.recordIds.includes(r.id));
                  const mastery = deriveMasteryLevel(r, plan);
                  const isSelected = selectedIds.has(r.id);
                  const question = getQuestionById(r.questionId);
                  const needsDiagnosis = !r.errorGene && !!question && isChoiceLike(question);

                  return (
                    <div key={r.id} className="flex items-start gap-2">
                      {/* 选择框 */}
                      <button
                        onClick={() => toggleSelect(r.id)}
                        className="shrink-0 mt-4"
                        style={{ color: isSelected ? 'var(--color-primary)' : 'var(--color-muted)' }}
                      >
                        {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                      </button>

                      {/* 卡片 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          {needsDiagnosis && (
                            <button
                              onClick={() => void handleRetryDiagnosis(r)}
                              disabled={retryingId === r.id}
                              className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md transition-colors disabled:opacity-60"
                              style={{
                                background: 'var(--color-surface)',
                                color: 'var(--color-error)',
                              }}
                            >
                              <Sparkles size={12} />
                              {retryingId === r.id ? '诊断中…' : 'AI 诊断待重试，点击重试'}
                            </button>
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); onAskTutor(r.questionId); }}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md transition-colors"
                            style={{
                              background: 'var(--card-tint-lavender)',
                              color: 'var(--color-primary)',
                            }}
                            aria-label="AI 解析"
                          >
                            <Sparkles size={12} />
                            AI 解析
                          </button>
                        </div>
                        <WrongRecordCard
                          record={r}
                          errorGenes={genesByRecordId.get(r.id)?.map(g => g.category)}
                          isExpanded={expandedId === r.id}
                          onToggleExpand={() => setExpandedId(expandedId === r.id ? null : r.id)}
                          onDelete={() => void handleDeleteRecord(r)}
                          masteryLevel={mastery}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
