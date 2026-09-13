import { useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Network, Grid3X3, GitBranch, Search, Filter, AlertTriangle, BarChart3, Play } from 'lucide-react';
import { KnowledgeGraph } from '@/components/knowledge/KnowledgeGraph';
import { KnowledgeNodeDetail } from '@/components/knowledge/KnowledgeNodeDetail';
import { MasteryHeatmap } from '@/components/knowledge/MasteryHeatmap';
import { KNOWLEDGE_TREES, SUBJECT_LABELS } from '@/data/knowledge';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { db } from '@/lib/db';
import { getAllNodeMastery } from '@/services/knowledgeGraphService';
import type { NodeMastery } from '@/services/knowledgeGraphService';
import type { KnowledgeProgress } from '@/types';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';

const SUBJECTS = Object.entries(SUBJECT_LABELS);
// eslint-disable-next-line react-refresh/only-export-components -- 纯函数导出便于单测，与组件 HMR 无关
/** 由 ?focus= 反查知识树所属科目 */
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
  const [progress, setProgress] = useState<KnowledgeProgress[]>([]);
  const [viewMode, setViewMode] = useState<'tree' | 'heatmap'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [masteryFilter, setMasteryFilter] = useState<'all' | 'unpracticed' | 'weak' | 'medium' | 'strong'>('all');
  const [nodeMasteryList, setNodeMasteryList] = useState<NodeMastery[]>([]);

  // load progress
  useEffect(() => {
    if (!currentUser) return;
    db.knowledgeProgress
      .where('subjectId')
      .equals(activeSubject)
      .and((p) => p.userId === currentUser.id)
      .toArray()
      .then(setProgress)
      .catch(() => setProgress([]));
  }, [activeSubject, currentUser]);

  // load node mastery data
  useEffect(() => {
    if (!currentUser) return;
    getAllNodeMastery(currentUser.id).then(setNodeMasteryList).catch(() => undefined);
  }, [currentUser]);

  const tree = useMemo(() => KNOWLEDGE_TREES[activeSubject] || [], [activeSubject]);

  const nodeById = useMemo(() => new Map(tree.map((n) => [n.id, n])), [tree]);

  const filteredTree = useMemo(() => {
    let filtered = tree;

    if (searchQuery.trim()) {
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
      filtered = tree.filter((n) => matchedIds.has(n.id));
    }

    if (masteryFilter !== 'all') {
      const progressMap = new Map(progress.map((p) => [p.nodeId, p.mastery]));
      const masteryMatched = new Set<string>();
      filtered.filter((n) => {
        const m = progressMap.get(n.id);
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
        return match;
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
      filtered = filtered.filter((n) => withAncestors.has(n.id));
    }

    return filtered;
  }, [tree, searchQuery, masteryFilter, progress, nodeById]);
  const selectedNode = useMemo(
    () => tree.find((n) => n.id === selectedNodeId) || null,
    [tree, selectedNodeId],
  );

  // summary stats
  const stats = useMemo(() => {
    const practiced = progress.filter((p) => p.practiceCount > 0);
    const total = tree.filter((n) => n.level > 0).length;
    const avgMastery = practiced.length
      ? Math.round(practiced.reduce((s, p) => s + p.mastery, 0) / practiced.length)
      : 0;
    return { total, practiced: practiced.length, avgMastery };
  }, [progress, tree]);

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

  const handleJump = (nodeId: string) => setSelectedNodeId(nodeId);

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
                onClick={() => { setActiveSubject(id); setSelectedNodeId(null); }}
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
                    onClick={() => setSelectedNodeId(n.nodeId)}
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
              progress={progress}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              className="h-full border border-gray-100 dark:border-gray-800"
            />
          ) : (
            <MasteryHeatmap
              tree={filteredTree}
              progress={progress}
              onSelectNode={setSelectedNodeId}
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
              progress={progress}
              onClose={() => setSelectedNodeId(null)}
              onJump={handleJump}
              onPractice={handlePractice}
              nodeMastery={nodeMasteryMap.get(selectedNode.id)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
