import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, CheckCircle, AlertTriangle, FileText, Save, Loader2, PenTool, Download, BarChart2, Clock, TrendingUp, Network, ArrowRight, Redo2, RotateCcw, ChevronRight } from 'lucide-react';
import { PageCover } from '@/components/PageCover';
import { WrongRecordCard } from '@/components/WrongRecordCard';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { usePageStore } from '@/store/usePageStore';
import { useMaterialStore } from '@/store/useMaterialStore';
import { SUBJECTS } from '@/data/knowledgeBase';
import { getQuestionById } from '@/data/questions';
import { summarizeWrongNotes, type WrongNoteInput } from '@/services/ai';
import { NoteOrganizer } from '@/components/NoteOrganizer';
import { db } from '@/lib/db';
import { KNOWLEDGE_TREES } from '@/data/knowledge';
import type { ErrorGeneTag, ErrorGeneCategory } from '@/types';
import toast from 'react-hot-toast';

export function WrongNoteSummaryPage() {
  const navigate = useNavigate();
  const { records, isLoading, fetchRecords, getTodayReviewQueue } = useWrongNoteStore();
  const practiceStore = usePracticeStore();
  const { settings, fetchSettings } = useSettingsStore();
  const { addPage, savePageContent } = usePageStore();
  const { addMaterial } = useMaterialStore();

  const [filterSubject, setFilterSubject] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedBlocks, setGeneratedBlocks] = useState<object[] | null>(null);
  const [generatedTitle, setGeneratedTitle] = useState('');
  const [activeTab, setActiveTab] = useState<'summary' | 'organizer'>('summary');
  const [errorGenes, setErrorGenes] = useState<ErrorGeneTag[]>([]);
  const [knowledgeMasteryMap, setKnowledgeMasteryMap] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    fetchRecords();
    fetchSettings();
    db.errorGenes.toArray().then(setErrorGenes).catch(() => {});
    // 加载知识点掌握度
    db.knowledgeProgress.where('userId').equals('main').toArray().then((rows) => {
      const map = new Map<string, number>();
      rows.forEach((r) => { if (r.mastery > 0) map.set(r.nodeId, r.mastery); });
      setKnowledgeMasteryMap(map);
    }).catch(() => {});
  }, [fetchRecords, fetchSettings]);

  const wrongRecords = useMemo(() => {
    return filterSubject ? records.filter(r => r.subject === filterSubject) : records;
  }, [records, filterSubject]);

  // 今日复习队列
  const reviewQueue = useMemo(() => getTodayReviewQueue(), [records]);

  // 按科目分组的复习队列
  const reviewBySubject = useMemo(() => {
    const map = new Map<string, number>();
    reviewQueue.forEach(r => {
      map.set(r.subject, (map.get(r.subject) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => b.count - a.count);
  }, [reviewQueue]);

  // 错题统计
  const stats = useMemo(() => {
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = records.filter(r => r.answeredAt >= weekAgo).length;
    const due = records.filter(r => !r.nextReviewAt || r.nextReviewAt <= now).length;

    // 按科目分布
    const bySubject = new Map<string, number>();
    records.forEach(r => {
      bySubject.set(r.subject, (bySubject.get(r.subject) ?? 0) + 1);
    });
    const subjectDist = SUBJECTS
      .map(s => ({ name: s.name, count: bySubject.get(s.id) ?? 0 }))
      .filter(s => s.count > 0)
      .sort((a, b) => b.count - a.count);

    // 按错误类型分布
    const ERROR_LABELS: Record<ErrorGeneCategory, string> = {
      'concept-forgotten': '概念遗忘',
      'concept-misunderstood': '概念误解',
      'application-failure': '应用困难',
      'confusion': '知识混淆',
      'misreading': '审题不清',
      'careless': '粗心失误',
      'calculation': '计算失误',
      'method': '方法不当',
      'time-pressure': '时间压力',
      'logic-gap': '逻辑跳跃',
    };
    const byCategory = new Map<string, number>();
    errorGenes.forEach(g => {
      byCategory.set(g.category, (byCategory.get(g.category) ?? 0) + 1);
    });
    const categoryDist = Array.from(byCategory.entries())
      .map(([cat, count]) => ({ label: ERROR_LABELS[cat as ErrorGeneCategory] ?? cat, count }))
      .sort((a, b) => b.count - a.count);

    return { total: records.length, due, thisWeek, subjectDist, categoryDist };
  }, [records, errorGenes]);

  // 知识图谱掌握度映射：knowledgePoint label → { mastery, subject, nodeId }
  const knowledgePointMastery = useMemo(() => {
    const result = new Map<string, { mastery: number; subject: string; nodeId: string }>();
    if (knowledgeMasteryMap.size === 0 || errorGenes.length === 0) return result;
    for (const [subjectId, nodes] of Object.entries(KNOWLEDGE_TREES)) {
      for (const node of nodes as { id: string; label: string }[]) {
        const mastery = knowledgeMasteryMap.get(node.id);
        if (mastery !== undefined) {
          result.set(node.label, { mastery, subject: subjectId, nodeId: node.id });
        }
      }
    }
    return result;
  }, [knowledgeMasteryMap, errorGenes]);

  // 错误基因按知识点分组 + 掌握度
  const genesByKnowledge = useMemo(() => {
    if (errorGenes.length === 0) return [];
    const grouped = new Map<string, { count: number; categories: Map<string, number> }>();
    errorGenes.forEach((g) => {
      const kp = g.knowledgePoint || '未分类';
      const entry = grouped.get(kp) || { count: 0, categories: new Map() };
      entry.count++;
      entry.categories.set(g.category, (entry.categories.get(g.category) ?? 0) + 1);
      grouped.set(kp, entry);
    });
    return Array.from(grouped.entries())
      .map(([kp, v]) => {
        const masteryInfo = knowledgePointMastery.get(kp);
        return { knowledgePoint: kp, count: v.count, categories: v.categories, mastery: masteryInfo?.mastery ?? -1, subject: masteryInfo?.subject ?? '' };
      })
      .sort((a, b) => {
        if (a.mastery < 0 && b.mastery >= 0) return 1;
        if (a.mastery >= 0 && b.mastery < 0) return -1;
        if (a.mastery >= 0 && b.mastery >= 0) return a.mastery - b.mastery;
        return b.count - a.count;
      });
  }, [errorGenes, knowledgePointMastery]);

  // 错题基因 map: recordId → genes
  const genesByRecordId = useMemo(() => {
    const map = new Map<string, { id: string; category: string }[]>();
    errorGenes.forEach(g => {
      const list = map.get(g.recordId) || [];
      list.push({ id: g.id, category: g.category });
      map.set(g.recordId, list);
    });
    return map;
  }, [errorGenes]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === wrongRecords.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(wrongRecords.map(r => r.id)));
    }
  };

  // 重做错题：按科目启动练习
  const handleStartRedo = async (subject: string) => {
    if (!subject) {
      toast.error('请先选择科目');
      return;
    }
    await practiceStore.startWrongQuestionPractice(subject);
    navigate('/practice');
  };

  // 单题重做：跳转到该科目练习
  const handleRedoSingle = (questionId: string) => {
    const q = getQuestionById(questionId);
    if (q?.subject) {
      practiceStore.startWrongQuestionPractice(q.subject).then(() => {
        navigate('/practice');
      });
    }
  };

  const handleGenerate = async () => {
    if (!settings?.aiApiKey) {
      toast.error('请先在设置中配置 AI API Key');
      return;
    }
    if (selectedIds.size === 0) {
      toast.error('请至少选择一道错题');
      return;
    }

    setIsGenerating(true);
    try {
      const selected = records.filter(r => selectedIds.has(r.id));
      const noteInputs: WrongNoteInput[] = selected.map(r => {
        const q = getQuestionById(r.questionId);
        return {
          question: q?.question || `题目 ID: ${r.questionId}`,
          userAnswer: r.userAnswer,
          correctAnswer: r.correctAnswer,
          explanation: q?.explanation,
          subject: r.subject,
        };
      });

      const result = await summarizeWrongNotes(noteInputs, settings);
      setGeneratedBlocks(result.blocks);
      setGeneratedTitle(result.title);
      toast.success('总结生成完成');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI 生成失败');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!generatedBlocks) return;
    const id = await addPage({
      title: generatedTitle,
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    await savePageContent(id, generatedBlocks);
    toast.success('已保存为笔记');
    navigate(`/doc/${id}`);
  };

  const handleSaveToMaterials = async () => {
    if (!generatedBlocks) return;
    // 先创建笔记页面
    const pageId = await addPage({
      title: generatedTitle,
      type: 'doc',
      parentId: null,
      taskId: null,
      date: null,
      tags: [],
    });
    await savePageContent(pageId, generatedBlocks);
    // 再创建资料库条目，关联笔记
    const materialId = await addMaterial({
      title: generatedTitle,
      type: 'article',
      url: null,
      tags: ['错题总结'],
      difficulty: 'intermediate',
      learningPathId: null,
      order: 0,
    });
    // 更新 material 的 aiNoteId 指向笔记页面
    const { updateMaterial } = useMaterialStore.getState();
    await updateMaterial(materialId, { aiNoteId: pageId });
    toast.success('已导入知识库');
    navigate(`/material/${materialId}`);
  };

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      <PageCover pageKey="wrong-note" title="错题基因分析" subtitle="AI 诊断知识漏洞 · 智能整理归纳" />

      {/* 深度分析入口 */}
      <button
        onClick={() => navigate('/wrong-analysis')}
        className="card-base !p-4 w-full flex items-center justify-between group transition-all hover:scale-[1.005]"
        style={{ cursor: 'pointer' }}
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'var(--card-tint-lavender)' }}>
            <BarChart2 size={18} style={{ color: 'var(--color-primary)' }} />
          </div>
          <div className="text-left">
            <p className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>深度错题分析</p>
            <p className="text-caption" style={{ color: 'var(--color-steel)' }}>错误类型分布 · 知识点弱点热力图 · 7日趋势</p>
          </div>
        </div>
        <ChevronRight size={18} className="transition-transform group-hover:translate-x-0.5" style={{ color: 'var(--color-steel)' }} />
      </button>

      {/* 今日复习队列 */}
      {reviewQueue.length > 0 && (
        <div
          className="card-base p-4"
          style={{
            borderColor: 'var(--color-error)',
            borderWidth: '1px',
            backgroundColor: 'var(--card-tint-rose)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <RotateCcw size={16} style={{ color: 'var(--color-error)' }} />
              <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
                今日复习
              </span>
              <span
                className="text-micro px-1.5 py-0.5 rounded-full font-bold"
                style={{ backgroundColor: 'var(--color-error)', color: 'var(--color-on-dark)' }}
              >
                {reviewQueue.length} 题
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            {reviewBySubject.map(({ subject, count }) => (
              <button
                key={subject}
                onClick={() => handleStartRedo(subject)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-caption-bold transition-all hover:scale-[1.02] active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <Redo2 size={13} />
                {subject}
                <span
                  className="text-micro px-1 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--color-error)', color: 'var(--color-on-dark)' }}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>

          {/* 全部科目一键重做 */}
          <button
            onClick={() => {
              // 取 reviewQueue 中最多的科目
              if (reviewBySubject.length > 0) {
                handleStartRedo(reviewBySubject[0].subject);
              }
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-caption-bold transition-all hover:scale-[1.01] active:scale-[0.99]"
            style={{
              backgroundColor: 'var(--color-error)',
              color: 'var(--color-on-dark)',
            }}
          >
            <Redo2 size={14} />
            开始重做
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* 错题统计概览 */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card-base p-4 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <AlertTriangle size={14} style={{ color: 'var(--color-error)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>总错题</span>
          </div>
          <span className="text-h4" style={{ color: 'var(--color-ink)' }}>{stats.total}</span>
        </div>
        <div className="card-base p-4 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <Clock size={14} style={{ color: 'var(--color-warning)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>待复习</span>
          </div>
          <span className="text-h4" style={{ color: 'var(--color-ink)' }}>{stats.due}</span>
        </div>
        <div className="card-base p-4 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <TrendingUp size={14} style={{ color: 'var(--color-primary)' }} />
            <span className="text-caption" style={{ color: 'var(--color-steel)' }}>本周新增</span>
          </div>
          <span className="text-h4" style={{ color: 'var(--color-ink)' }}>{stats.thisWeek}</span>
        </div>
      </div>

      {/* 科目分布 + 错误类型分布 */}
      {(stats.subjectDist.length > 0 || stats.categoryDist.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stats.subjectDist.length > 0 && (
            <div className="card-base p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <BarChart2 size={14} style={{ color: 'var(--color-primary)' }} />
                <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>科目分布</span>
              </div>
              <div className="space-y-2">
                {stats.subjectDist.map(s => (
                  <div key={s.name} className="flex items-center gap-2">
                    <span className="text-caption w-20 truncate" style={{ color: 'var(--color-charcoal)' }}>{s.name}</span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round((s.count / stats.total) * 100)}%`,
                          backgroundColor: 'var(--color-primary)',
                        }}
                      />
                    </div>
                    <span className="text-caption w-8 text-right" style={{ color: 'var(--color-steel)' }}>{s.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {stats.categoryDist.length > 0 && (
            <div className="card-base p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <AlertTriangle size={14} style={{ color: 'var(--color-warning)' }} />
                <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>错误类型</span>
              </div>
              <div className="space-y-2">
                {stats.categoryDist.map(c => (
                  <div key={c.label} className="flex items-center gap-2">
                    <span className="text-caption w-20 truncate" style={{ color: 'var(--color-charcoal)' }}>{c.label}</span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round((c.count / (stats.categoryDist.reduce((s, x) => s + x.count, 0) || 1)) * 100)}%`,
                          backgroundColor: 'var(--color-warning)',
                        }}
                      />
                    </div>
                    <span className="text-caption w-8 text-right" style={{ color: 'var(--color-steel)' }}>{c.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 知识点薄弱图谱 */}
      {genesByKnowledge.length > 0 && (
        <div className="card-base p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <Network size={14} style={{ color: 'var(--color-primary)' }} />
              <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>知识点薄弱图谱</span>
            </div>
            <button
              onClick={() => navigate('/knowledge')}
              className="text-caption flex items-center gap-0.5"
              style={{ color: 'var(--color-primary)' }}
            >
              知识图谱 <ArrowRight size={10} />
            </button>
          </div>
          <div className="space-y-2">
            {genesByKnowledge.slice(0, 8).map((kp) => (
              <button
                key={kp.knowledgePoint}
                onClick={() => kp.subject ? navigate(`/knowledge?subject=${kp.subject}`) : undefined}
                className="w-full flex items-center gap-2 group"
              >
                <span className="text-caption w-24 truncate text-left group-hover:text-primary-500 transition-colors" style={{ color: 'var(--color-charcoal)' }} title={kp.knowledgePoint}>
                  {kp.knowledgePoint}
                </span>
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--color-hairline)' }}>
                  {kp.mastery >= 0 ? (
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${kp.mastery}%`,
                        backgroundColor: kp.mastery >= 70 ? 'var(--color-success)' : kp.mastery >= 40 ? 'var(--color-warning)' : 'var(--color-error)',
                      }}
                    />
                  ) : (
                    <div className="h-full rounded-full bg-gray-300 dark:bg-gray-600" style={{ width: '100%', opacity: 0.3 }} />
                  )}
                </div>
                <span
                  className="text-caption w-10 text-right"
                  style={{ color: kp.mastery >= 0 ? (kp.mastery >= 70 ? 'var(--color-success)' : kp.mastery >= 40 ? 'var(--color-warning)' : 'var(--color-error)') : 'var(--color-steel)' }}
                >
                  {kp.mastery >= 0 ? `${kp.mastery}%` : '未练习'}
                </span>
                <span className="text-caption w-6 text-right" style={{ color: 'var(--color-steel)' }}>{kp.count}</span>
              </button>
            ))}
          </div>
          <p className="text-caption mt-2" style={{ color: 'var(--color-steel)' }}>
            共 {genesByKnowledge.length} 个知识点涉及错题 · 颜色为图谱掌握度
          </p>
        </div>
      )}

      <div className="flex gap-0.5 p-0.5 rounded-md" style={{ backgroundColor: 'var(--color-surface)' }}>
        <button
          onClick={() => setActiveTab('summary')}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-sm text-caption-bold transition-all"
          style={{
            backgroundColor: activeTab === 'summary' ? 'var(--color-canvas)' : 'transparent',
            color: activeTab === 'summary' ? 'var(--color-ink)' : 'var(--color-steel)',
            boxShadow: activeTab === 'summary' ? 'var(--shadow-card)' : 'none',
          }}
        >
          <Sparkles size={14} /> 错题总结
        </button>
        <button
          onClick={() => setActiveTab('organizer')}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-sm text-caption-bold transition-all"
          style={{
            backgroundColor: activeTab === 'organizer' ? 'var(--color-canvas)' : 'transparent',
            color: activeTab === 'organizer' ? 'var(--color-ink)' : 'var(--color-steel)',
            boxShadow: activeTab === 'organizer' ? 'var(--shadow-card)' : 'none',
          }}
        >
          <PenTool size={14} /> 笔记整理
        </button>
      </div>

      {activeTab === 'organizer' && (
        <div className="card-feature">
          <NoteOrganizer />
        </div>
      )}

      {activeTab === 'summary' && (
      <>
      {/* 科目筛选 */}
      <div className="flex gap-1.5 flex-wrap">
        <button
          onClick={() => { setFilterSubject(''); setSelectedIds(new Set()); }}
          className="pill-tab"
          style={!filterSubject ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' } : undefined}
        >
          全部
        </button>
        {SUBJECTS.map(s => (
          <button
            key={s.id}
            onClick={() => { setFilterSubject(s.id); setSelectedIds(new Set()); }}
            className="pill-tab"
            style={filterSubject === s.id ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' } : undefined}
          >
            {s.name}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16" style={{ color: 'var(--color-steel)' }}>
          <p className="text-body-sm">加载中...</p>
        </div>
      ) : wrongRecords.length === 0 ? (
        <div className="card-feature flex flex-col items-center justify-center py-16">
          <CheckCircle size={40} className="mb-3 opacity-30" style={{ color: 'var(--color-success)' }} />
          <p className="text-body-sm-medium" style={{ color: 'var(--color-slate)' }}>暂无错题</p>
          <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>继续刷题，错题会自动记录在这里</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <button
              onClick={toggleAll}
              className="text-caption"
              style={{ color: 'var(--color-primary)' }}
            >
              {selectedIds.size === wrongRecords.length ? '取消全选' : '全选'}
            </button>
            <div className="flex items-center gap-3">
              <span className="text-caption" style={{ color: 'var(--color-steel)' }}>已选 {selectedIds.size} / {wrongRecords.length}</span>
              <button
                onClick={handleGenerate}
                disabled={selectedIds.size === 0 || isGenerating}
                className="btn-primary"
              >
                {isGenerating ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )}
                {isGenerating ? '生成中...' : 'AI 生成总结'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {wrongRecords.map(record => (
              <div
                key={record.id}
                onClick={() => toggleSelect(record.id)}
                className="cursor-pointer"
                style={{
                  borderColor: selectedIds.has(record.id) ? 'var(--color-primary)' : undefined,
                  borderWidth: selectedIds.has(record.id) ? '2px' : undefined,
                  borderRadius: selectedIds.has(record.id) ? '12px' : undefined,
                  backgroundColor: selectedIds.has(record.id) ? 'var(--card-tint-lavender)' : undefined,
                  padding: selectedIds.has(record.id) ? '2px' : undefined,
                }}
              >
                <WrongRecordCard
                  record={record}
                  genes={genesByRecordId.get(record.id)}
                  onReview={() => {}}
                  onRedo={handleRedoSingle}
                />
              </div>
            ))}
          </div>

          {generatedBlocks && (
            <div className="card-feature space-y-4" style={{ borderColor: 'var(--color-primary)', borderWidth: '2px' }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                  <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>{generatedTitle}</h3>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleSave}
                    className="btn-primary"
                  >
                    <Save size={14} />
                    保存为笔记
                  </button>
                  <button
                    onClick={handleSaveToMaterials}
                    className="btn-primary"
                    style={{ backgroundColor: 'var(--color-success)' }}
                  >
                    <Download size={14} />
                    一键导入知识库
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {generatedBlocks.map((block, i) => {
                  const b = block as { type: string; content?: { text: string }[]; props?: { level?: number } };
                  const text = b.content?.map(c => c.text).join('') || '';
                  if (b.type === 'heading') {
                    const level = b.props?.level || 2;
                    if (level === 1) return <h1 key={i} className="text-h4" style={{ color: 'var(--color-ink)' }}>{text}</h1>;
                    return <h3 key={i} className="text-body-md-medium mt-3" style={{ color: 'var(--color-ink)' }}>{text}</h3>;
                  }
                  if (b.type === 'bulletListItem') {
                    return <li key={i} className="text-body-sm ml-4" style={{ color: 'var(--color-charcoal)' }}>{text}</li>;
                  }
                  return <p key={i} className="text-body-sm" style={{ color: 'var(--color-charcoal)' }}>{text}</p>;
                })}
              </div>
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
