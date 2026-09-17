import { useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Network, Grid3X3, GitBranch, Search, Filter, AlertTriangle, BarChart3, Play, ChevronsUpDown } from 'lucide-react';
import { KnowledgeGraph, type NodeMasteryMap, type NodeMasteryInfo } from '@/components/knowledge/KnowledgeGraph';
import { KnowledgeNodeDetail } from '@/components/knowledge/KnowledgeNodeDetail';
import { MasteryHeatmap } from '@/components/knowledge/MasteryHeatmap';
import { KNOWLEDGE_TREES, SUBJECT_LABELS } from '@/data/knowledge';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { getAllNodeMastery } from '@/services/knowledgeGraphService';
import type { NodeMastery } from '@/services/knowledgeGraphService';
import { findTextbookNodeId } from '@/data/knowledge/textbookNodeMap';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';

const SUBJECTS = Object.entries(SUBJECT_LABELS);

/** 由叶节点掌握度向上聚合出章/根节点值（均值；practiced 任一为真） */
function buildMasteryMap(tree: { id: string; level: number; parentId: string | null }[], list: NodeMastery[]): NodeMasteryMap {
  const map: NodeMasteryMap = new Map();
  for (const m of list) {
    map.set(m.nodeId, { mastery: m.masteryScore, practiced: m.attempted > 0, totalQuestions: m.totalQuestions });
  }
  // 自底向上：level 2 → 1 → 0
  const byLevel = new Map<number, typeof tree>();
  for (const n of tree) {
    const list2 = byLevel.get(n.level) ?? [];
    list2.push(n);
    byLevel.set(n.level, list2);
  }
  const maxLevel = Math.max(...byLevel.keys(), 0);
  for (let level = maxLevel; level > 0; level--) {
    for (const n of byLevel.get(level) ?? []) {
      const info = map.get(n.id);
      if (info) continue;
      const children = tree.filter(c => c.parentId === n.id).map(c => map.get(c.id)).filter(Boolean) as NodeMasteryInfo[];
      if (children.length === 0) continue;
      const practicedChildren = children.filter(c => c.practiced);
      map.set(n.id, {
        mastery: practicedChildren.length
          ? Math.round(practicedChildren.reduce((s, c) => s + c.mastery, 0) / practicedChildren.length)
          : 0,
        practiced: practicedChildren.length > 0,
        totalQuestions: children.reduce((s, c) => s + c.totalQuestions, 0),
      });
    }
  }
  return map;
}

// eslint-disable-next-line react-refresh/only-export-components -- 纯函数导出便于单测，与组件 HMR 无关
export function findFocusSubject(nodeId: string): string | null {
  for (const [sid, tree] of Object.entries(KNOWLEDGE_TREES)) {
    if (tree.some((n) => n.id === nodeId)) return sid;
  }
  return null;
}

export function KnowledgeGraphPage() {
  const navigate = useNavigate();
  const { subjectId: urlSubject } = useParams<{ subjectId?: string }>();
  const [searchParams] = useSearchParams();
  const focusParam = searchParams.get('focus');
  const focusSubject = focusParam ? findFocusSubject(focusParam) : null;
  const currentUser = useAuthStore((s) => s.currentUser);

  const [activeSubject, setActiveSubject] = useState(
    focusSubject ?? (urlSubject && KNOWLEDGE_TREES[urlSubject] ? urlSubject : SUBJECTS[0]?.[0] ?? ''),
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    focusParam && focusSubject ? focusParam : null,
  );
  const [viewMode, setViewMode] = useState<'tree' | 'heatmap'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [masteryFilter, setMasteryFilter] = useState<'all' | 'unpracticed' | 'weak' | 'medium' | 'strong'>('all');
  const [nodeMasteryList, setNodeMasteryList] = useState<NodeMastery[]>([]);
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());

  // load node mastery data（实时计算：accuracy/coverage/遗忘曲线/考频）
  useEffect(() => {
    if (!currentUser) return;
    getAllNodeMastery(currentUser.id).then(setNodeMasteryList).catch(() => undefined);
  }, [currentUser]);

  const tree = useMemo(() => KNOWLEDGE_TREES[activeSubject] || [], [activeSubject]);

  const nodeById = useMemo(() => new Map(tree.map((n) => [n.id, n])), [tree]);

  const masteryMap = useMemo(
    () => buildMasteryMap(tree, nodeMasteryList.filter(m => m.subject === activeSubject)),
    [tree, nodeMasteryList, activeSubject],
  );

  // 筛选（搜索/掌握度）激活时展开全树，否则按章折叠
  const filtering = searchQuery.trim().length > 0 || masteryFilter !== 'all';

  // 分三段 memo，让「未筛选」默认路径不再依赖 masteryMap：
  // 掌握度数据异步加载时 filteredTree 保持同一引用，避免 KnowledgeGraph
  // 因 tree prop 变化而销毁重建图（销毁重建与 G6 异步布局竞态，产生
  // "Cannot read properties of undefined (reading 'draw')" 未处理拒绝）。
  const baseTree = useMemo(() => {
    if (!searchQuery.trim()) return tree;
    const q = searchQuery.trim().toLowerCase();
    const matchedIds = new Set<string>();
    tree.forEach((n) => {
      if (n.label.toLowerCase().includes(q)) {
        matchedIds.add(n.id);
        let cur: typeof n | undefined = n;
        while (cur?.parentId && nodeById.has(cur.parentId)) {
          matchedIds.add(cur.parentId);
          cur = nodeById.get(cur.parentId);
        }
      }
    });
    return tree.filter((n) => matchedIds.has(n.id));
  }, [tree, searchQuery, nodeById]);

  const masteryTree = useMemo(() => {
    if (masteryFilter === 'all') return baseTree;
    const masteryMatched = new Set<string>();
    baseTree.forEach((n) => {
      const info = masteryMap.get(n.id);
      const m = info?.practiced ? info.mastery : undefined;
      const match = (() => {
        switch (masteryFilter) {
          case 'unpracticed': return m === undefined;
          case 'weak': return m !== undefined && m < 40;
          case 'medium': return m !== undefined && m >= 40 && m < 80;
          case 'strong': return m !== undefined && m >= 80;
          default: return true;
        }
      })();
      if (match) masteryMatched.add(n.id);
    });
    const withAncestors = new Set<string>();
    masteryMatched.forEach((id) => {
      withAncestors.add(id);
      let cur = nodeById.get(id);
      while (cur?.parentId && nodeById.has(cur.parentId)) {
        withAncestors.add(cur.parentId);
        cur = nodeById.get(cur.parentId);
      }
    });
    return baseTree.filter((n) => withAncestors.has(n.id));
  }, [baseTree, masteryFilter, masteryMap, nodeById]);

  const filteredTree = useMemo(() => {
    if (filtering) return masteryTree;
    // 章级折叠：叶节点仅在其章展开时显示
    return masteryTree.filter((n) => {
      if (n.level <= 1) return true;
      let cur = nodeById.get(n.id);
      while (cur?.parentId) {
        const parent = nodeById.get(cur.parentId);
        if (parent && expandedChapters.has(parent.id)) return true;
        if (!parent) return false;
        cur = parent;
      }
      return false;
    });
  }, [masteryTree, expandedChapters, nodeById, filtering]);

  const selectedNode = useMemo(
    () => tree.find((n) => n.id === selectedNodeId) || null,
    [tree, selectedNodeId],
  );

  // summary stats
  const stats = useMemo(() => {
    const detailNodes = tree.filter((n) => n.level > 0);
    const practicedInfos = detailNodes
      .filter((n) => n.level >= 2)
      .map((n) => masteryMap.get(n.id))
      .filter((i): i is NodeMasteryInfo => !!i && i.practiced);
    return {
      total: detailNodes.length,
      practiced: detailNodes.filter((n) => masteryMap.get(n.id)?.practiced).length,
      avgMastery: practicedInfos.length
        ? Math.round(practicedInfos.reduce((s, i) => s + i.mastery, 0) / practicedInfos.length)
        : 0,
    };
  }, [tree, masteryMap]);

  const nodeMasteryMap = useMemo(() => new Map(nodeMasteryList.map((m) => [m.nodeId, m])), [nodeMasteryList]);
  const examFrequencyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of nodeMasteryList) {
      if (m.examFrequency > 0) map.set(m.nodeId, m.examFrequency);
    }
    return map;
  }, [nodeMasteryList]);
  const weakNodes = useMemo(
    () => nodeMasteryList.filter((n) => n.needsReview).sort((a, b) => b.examFrequency * 0.4 - b.masteryScore * 0.6 - (a.examFrequency * 0.4 - a.masteryScore * 0.6)).slice(0, 5),
    [nodeMasteryList],
  );

  // 跨科目掌握度总览：四科并列，一眼看出哪科最薄弱（点击切换科目）
  const subjectOverview = useMemo(() => {
    return SUBJECTS.map(([sid, label]) => {
      const nodes = nodeMasteryList.filter((m) => m.subject === sid);
      const practiced = nodes.filter((n) => n.attempted > 0);
      const avg = practiced.length
        ? Math.round(practiced.reduce((s, n) => s + n.masteryScore, 0) / practiced.length)
        : 0;
      const practicedCount = practiced.length;
      const totalCount = nodes.length;
      const weakCount = nodes.filter((n) => n.needsReview).length;
      return { sid, label, avg, practicedCount, totalCount, weakCount };
    });
  }, [nodeMasteryList]);

  const handleJump = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    // 跳转目标若是章级节点，自动展开其子节点
    const target = nodeById.get(nodeId);
    if (target && tree.some(n => n.parentId === nodeId)) {
      setExpandedChapters(prev => new Set(prev).add(nodeId));
    }
  }, [nodeById, tree]);

  const handleSelectNode = useCallback((nodeId: string) => {
    if (!nodeId) {
      setSelectedNodeId(null);
      return;
    }
    handleJump(nodeId);
  }, [handleJump]);

  const handlePractice = useCallback((nodeId: string) => {
    const mastery = nodeMasteryMap.get(nodeId);
    const ids = mastery?.recommendedQuestionIds || [];
    if (ids.length === 0) {
      const node = tree.find(n => n.id === nodeId);
      if (node?.relatedQuestions?.length) {
        usePracticeStore.getState().startKnowledgePointPractice(activeSubject, node.relatedQuestions);
      }
      return;
    }
    usePracticeStore.getState().startKnowledgePointPractice(activeSubject, ids);
  }, [nodeMasteryMap, activeSubject, tree]);

  const handleSubjectSwitch = useCallback((id: string) => {
    setActiveSubject(id);
    setSelectedNodeId(null);
    navigate(`/knowledge/${id}`, { replace: true });
  }, [navigate]);

  const toggleAllChapters = useCallback(() => {
    const chapterIds = tree.filter(n => n.level === 1).map(n => n.id);
    const allExpanded = chapterIds.length > 0 && chapterIds.every(id => expandedChapters.has(id));
    setExpandedChapters(allExpanded ? new Set() : new Set(chapterIds));
  }, [tree, expandedChapters]);

  const textbookNodeId = useMemo(
    () => (selectedNode ? findTextbookNodeId(activeSubject, selectedNode, tree) : null),
    [activeSubject, selectedNode, tree],
  );

  return (
    <div className="h-full flex flex-col">
      {/* top bar */}
      <div className="shrink-0 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="max-w-[1600px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(ROUTES.LEARNING_HUB)}
              className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              aria-label="返回学习资源"
              title="返回学习资源"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="flex items-center gap-2">
              <Network size={20} className="text-primary-500" />
              <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">知识图谱</h1>
            </div>
          </div>

          {/* subject tabs */}
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
            {SUBJECTS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => handleSubjectSwitch(id)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-bold transition-all',
                  activeSubject === id
                    ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* stats bar + view toggle */}
        <div className="max-w-[1600px] mx-auto px-6 pb-3 flex items-center justify-between text-xs text-gray-400">
          <div className="flex items-center gap-6">
            <span>知识点 <b className="text-gray-600 dark:text-gray-300">{stats.total}</b></span>
            <span>已练习 <b className="text-gray-600 dark:text-gray-300">{stats.practiced}</b></span>
            <span>平均掌握度 <b className="text-gray-600 dark:text-gray-300">{stats.avgMastery}%</b></span>
            <span className="flex items-center gap-1"><BarChart3 size={12} className="text-amber-500" /> 真题考频 <b className="text-amber-600 dark:text-amber-400">{examFrequencyMap.size}</b></span>
            {filteredTree.length < tree.length && (
              <span className="text-amber-500">筛选中 {filteredTree.length}/{tree.length}</span>
            )}
          </div>
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('tree')}
              className={cn(
                'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-all',
                viewMode === 'tree'
                  ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700',
              )}
            >
              <GitBranch size={12} /> 树状
            </button>
            <button
              onClick={() => setViewMode('heatmap')}
              className={cn(
                'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-all',
                viewMode === 'heatmap'
                  ? 'bg-white dark:bg-gray-700 text-primary-600 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700',
              )}
            >
              <Grid3X3 size={12} /> 热力图
            </button>
          </div>
        </div>

        {/* 跨科目掌握度总览：四科并列对比，点击切换科目 */}
        <div className="max-w-[1600px] mx-auto px-6 pb-3 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {subjectOverview.map(({ sid, label, avg, practicedCount, totalCount, weakCount }) => {
            const active = activeSubject === sid;
            const avgColor = avg >= 60 ? 'text-emerald-600 dark:text-emerald-400' : avg >= 40 ? 'text-yellow-600 dark:text-yellow-400' : avg > 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-400';
            const barColor = avg >= 60 ? 'bg-emerald-500' : avg >= 40 ? 'bg-yellow-500' : avg > 0 ? 'bg-red-500' : 'bg-gray-300 dark:bg-gray-600';
            return (
              <button
                key={sid}
                onClick={() => handleSubjectSwitch(sid)}
                title={`${label}：已练 ${practicedCount}/${totalCount} 个知识点${weakCount > 0 ? `，薄弱 ${weakCount} 个` : ''}`}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-all text-left',
                  active
                    ? 'border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-primary-200 dark:hover:border-primary-800',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-xs font-bold truncate', active ? 'text-primary-600 dark:text-primary-400' : 'text-gray-600 dark:text-gray-300')}>
                      {label}
                    </span>
                    <span className={cn('text-xs font-bold tabular-nums shrink-0', avgColor)}>
                      {practicedCount > 0 ? `${avg}%` : '—'}
                    </span>
                  </div>
                  <div className="mt-1 h-1 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className={cn('h-full rounded-full transition-all', barColor)}
                      style={{ width: `${avg}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[10px] text-gray-400 truncate">
                    已练 {practicedCount}/{totalCount}
                    {weakCount > 0 && <span className="text-red-400 dark:text-red-500"> · 薄弱 {weakCount}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* search + filter toolbar */}
      <div className="shrink-0 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="max-w-[1600px] mx-auto px-6 py-2 flex items-center gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索知识点..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <div className="flex items-center gap-1">
            <Filter size={12} className="text-gray-400" />
            {(['all', 'unpracticed', 'weak', 'medium', 'strong'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setMasteryFilter(f)}
                className={cn(
                  'px-2 py-1 rounded text-xs font-medium transition-all',
                  masteryFilter === f
                    ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                    : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300',
                )}
              >
                {f === 'all' ? '全部' : f === 'unpracticed' ? '未练习' : f === 'weak' ? '薄弱' : f === 'medium' ? '中等' : '熟练'}
              </button>
            ))}
          </div>
          {viewMode === 'tree' && !filtering && (
            <button
              onClick={toggleAllChapters}
              className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-all"
              title="展开/收起全部章节"
            >
              <ChevronsUpDown size={12} />
              {expandedChapters.size > 0 ? '收起全部' : '展开全部'}
            </button>
          )}
        </div>
      </div>

      {/* weak nodes recommendation bar */}
      {weakNodes.length > 0 && (
        <div className="shrink-0 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800">
          <div className="max-w-[1600px] mx-auto px-6 py-2 flex items-center gap-3">
            <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">薄弱知识点：</span>
            <div className="flex items-center gap-2 overflow-x-auto">
              {weakNodes.map((n) => (
                <div key={n.nodeId} className="flex items-center">
                  <button
                    onClick={() => handleSelectNode(n.nodeId)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-700 text-xs font-medium text-gray-700 dark:text-gray-300 hover:border-primary-400 transition-colors whitespace-nowrap"
                  >
                    {n.label}
                    {n.examFrequency > 0 && (
                      <span className="ml-1.5 text-amber-600 dark:text-amber-400">考{n.examFrequency}次</span>
                    )}
                  </button>
                  {n.recommendedQuestionIds.length > 0 && (
                    <button
                      onClick={() => handlePractice(n.nodeId)}
                      className="ml-1 p-1 rounded-md hover:bg-amber-200 dark:hover:bg-amber-800 text-amber-600 dark:text-amber-400 transition-colors"
                      title={`练习 ${n.recommendedQuestionIds.length} 题`}
                    >
                      <Play size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* content */}
      <div className="flex-1 flex min-h-0">
        {/* graph area */}
        <div className="flex-1 min-w-0 p-4">
          {viewMode === 'tree' ? (
            <KnowledgeGraph
              tree={filteredTree}
              masteryMap={masteryMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={handleSelectNode}
              className="h-full border border-gray-100 dark:border-gray-800"
            />
          ) : (
            <MasteryHeatmap
              tree={filteredTree}
              masteryMap={masteryMap}
              onSelectNode={handleSelectNode}
              onPractice={handlePractice}
              examFrequencyMap={examFrequencyMap}
              className="h-full border border-gray-100 dark:border-gray-800 rounded-xl"
            />
          )}
        </div>

        {/* detail sidebar */}
        {selectedNode && (
          <div className="w-80 shrink-0 border-l border-gray-100 dark:border-gray-800 overflow-hidden">
            <KnowledgeNodeDetail
              node={selectedNode}
              allNodes={tree}
              masteryMap={masteryMap}
              onClose={() => setSelectedNodeId(null)}
              onJump={handleJump}
              onPractice={handlePractice}
              nodeMastery={nodeMasteryMap.get(selectedNode.id)}
              subject={activeSubject}
              textbookNodeId={textbookNodeId}
            />
          </div>
        )}
      </div>
    </div>
  );
}
