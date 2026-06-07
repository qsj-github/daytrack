import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Network, Grid3X3, GitBranch, Search, Filter } from 'lucide-react';
import { KnowledgeGraph } from '@/components/knowledge/KnowledgeGraph';
import { KnowledgeNodeDetail } from '@/components/knowledge/KnowledgeNodeDetail';
import { MasteryHeatmap } from '@/components/knowledge/MasteryHeatmap';
import { KNOWLEDGE_TREES, SUBJECT_LABELS } from '@/data/knowledge';
import { useAuthStore } from '@/store/useAuthStore';
import { db } from '@/lib/db';
import type { KnowledgeProgress } from '@/types';
import { cn } from '@/utils/cn';

const SUBJECTS = Object.entries(SUBJECT_LABELS);

export function KnowledgeGraphPage() {
  const navigate = useNavigate();
  const { subjectId: urlSubject } = useParams<{ subjectId?: string }>();
  const currentUser = useAuthStore((s) => s.currentUser);

  const [activeSubject, setActiveSubject] = useState(
    urlSubject && KNOWLEDGE_TREES[urlSubject] ? urlSubject : SUBJECTS[0][0],
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [progress, setProgress] = useState<KnowledgeProgress[]>([]);
  const [viewMode, setViewMode] = useState<'tree' | 'heatmap'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [masteryFilter, setMasteryFilter] = useState<'all' | 'unpracticed' | 'weak' | 'medium' | 'strong'>('all');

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

  const tree = useMemo(() => KNOWLEDGE_TREES[activeSubject] || [], [activeSubject]);

  // filter tree by search + mastery
  const filteredTree = useMemo(() => {
    let filtered = tree;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter((n) => n.label.toLowerCase().includes(q));
    }
    if (masteryFilter !== 'all') {
      const progressMap = new Map(progress.map((p) => [p.nodeId, p.mastery]));
      filtered = filtered.filter((n) => {
        const m = progressMap.get(n.id);
        switch (masteryFilter) {
          case 'unpracticed': return m === undefined;
          case 'weak': return m !== undefined && m < 40;
          case 'medium': return m !== undefined && m >= 40 && m < 80;
          case 'strong': return m !== undefined && m >= 80;
        }
      });
    }
    return filtered;
  }, [tree, searchQuery, masteryFilter, progress]);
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

  const handleJump = (nodeId: string) => setSelectedNodeId(nodeId);

  return (
    <div className="h-full flex flex-col">
      {/* top bar */}
      <div className="shrink-0 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="max-w-[1600px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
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
            />
          </div>
        )}
      </div>
    </div>
  );
}
