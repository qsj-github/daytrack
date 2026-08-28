import { useState, useMemo } from 'react';
import { Search, BookOpen, ArrowUpDown, Layers } from 'lucide-react';
import type { ErrorGeneTag, WeaknessPlan, ErrorGeneCategory } from '@/types';

/* ---------- constants ---------- */

const PHASE_LABELS: Record<string, string> = {
  detected: '检测中',
  learning: '学习中',
  practicing: '练习中',
  reviewing: '复习中',
  mastered: '已掌握',
};

const PHASE_COLORS: Record<string, { bg: string; fg: string }> = {
  detected:   { bg: 'var(--card-tint-gray)',      fg: 'var(--color-steel)' },
  learning:   { bg: 'var(--card-tint-lavender)',   fg: 'var(--color-primary)' },
  practicing: { bg: 'var(--card-tint-sky)',        fg: 'var(--color-link-blue, #0075de)' },
  reviewing:  { bg: 'var(--card-tint-yellow)',     fg: 'var(--color-warning)' },
  mastered:   { bg: 'var(--card-tint-mint)',       fg: 'var(--color-success)' },
};

const ERROR_LABELS: Record<ErrorGeneCategory, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  confusion: '知识混淆',
  misreading: '审题不清',
  careless: '粗心失误',
  calculation: '计算失误',
  method: '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
  'knowledge-gap': '知识缺口',
  unknown: '未明确',
};

type SortKey = 'mastery-asc' | 'errors-desc';

/* ---------- props ---------- */

interface KnowledgeGraphPanelProps {
  genes: ErrorGeneTag[];
  plans: WeaknessPlan[];
  knowledgeMasteryMap: Map<string, number>; // nodeId → mastery 0-100
  knowledgeTrees: Record<string, { id: string; label: string }[]>; // subjectId → nodes
  onNodeClick?: (nodeId: string, subject: string) => void;
}

/* ---------- helpers ---------- */

function getMasteryColor(v: number): string {
  if (v < 30) return 'var(--color-error)';
  if (v < 60) return '#f59e0b';
  return 'var(--color-success)';
}

/* ---------- component ---------- */

export function KnowledgeGraphPanel({
  genes,
  plans,
  knowledgeMasteryMap,
  knowledgeTrees,
  onNodeClick,
}: KnowledgeGraphPanelProps) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('mastery-asc');

  // Build subject → node[] enriched with stats
  const sections = useMemo(() => {
    const result: {
      subject: string;
      nodes: {
        id: string;
        label: string;
        mastery: number;
        errorCount: number;
        categories: ErrorGeneCategory[];
        plan?: WeaknessPlan;
      }[];
      totalErrors: number;
    }[] = [];

    for (const [subject, treeNodes] of Object.entries(knowledgeTrees)) {
      const subjectPlans = plans.filter((p) => p.subject === subject);
      const subjectGenes = genes.filter((g) =>
        subjectPlans.some((p) => p.knowledgePoint === g.knowledgePoint),
      );

      const enriched = treeNodes
        .map((tn) => {
          const kp = tn.label;
          const nodePlans = subjectPlans.filter((p) => p.knowledgePoint === kp);
          const nodeGenes = subjectGenes.filter((g) => g.knowledgePoint === kp);
          const mastery = knowledgeMasteryMap.get(tn.id) ?? 0;
          const categories = [...new Set(nodeGenes.map((g) => g.category))];
          const bestPlan = nodePlans[0]; // primary plan for phase label

          return {
            id: tn.id,
            label: kp,
            mastery,
            errorCount: nodeGenes.length,
            categories,
            plan: bestPlan,
          };
        })
        .filter((n) => {
          if (!query.trim()) return true;
          return n.label.toLowerCase().includes(query.trim().toLowerCase());
        });

      // sort
      const sorted = [...enriched].sort((a, b) => {
        if (sortKey === 'mastery-asc') return a.mastery - b.mastery;
        return b.errorCount - a.errorCount;
      });

      const totalErrors = subjectGenes.length;
      if (sorted.length > 0 || !query.trim()) {
        result.push({ subject, nodes: sorted, totalErrors });
      }
    }

    // sort sections by total errors desc
    result.sort((a, b) => b.totalErrors - a.totalErrors);
    return result;
  }, [genes, plans, knowledgeMasteryMap, knowledgeTrees, query, sortKey]);

  const hasData =
    Object.keys(knowledgeTrees).length > 0 &&
    Object.values(knowledgeTrees).some((arr) => arr.length > 0);

  /* ---------- empty state ---------- */
  if (!hasData) {
    return (
      <div
        className="card-base flex flex-col items-center justify-center py-16 gap-3"
        style={{ color: 'var(--color-steel)' }}
      >
        <Layers size={40} strokeWidth={1.5} style={{ color: 'var(--color-muted)' }} />
        <p className="text-body-md font-medium">暂无知识点数据</p>
        <p className="text-caption">完成一些练习后，知识点图谱将自动生成</p>
      </div>
    );
  }

  /* ---------- render ---------- */
  return (
    <div className="space-y-4">
      {/* toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* search */}
        <div
          className="flex items-center gap-2 flex-1 min-w-[180px] px-3 py-2 rounded-lg"
          style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-hairline)' }}
        >
          <Search size={16} style={{ color: 'var(--color-steel)', flexShrink: 0 }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索知识点..."
            className="bg-transparent outline-none text-body-md flex-1 min-w-0"
            style={{ color: 'var(--color-ink)' }}
          />
        </div>

        {/* sort toggle */}
        <button
          onClick={() => setSortKey((k) => (k === 'mastery-asc' ? 'errors-desc' : 'mastery-asc'))}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-caption-bold transition-colors"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            color: 'var(--color-charcoal)',
          }}
        >
          <ArrowUpDown size={14} />
          {sortKey === 'mastery-asc' ? '掌握度 ↑' : '错题数 ↓'}
        </button>
      </div>

      {/* sections */}
      {sections.map((sec) => (
        <div key={sec.subject} className="space-y-2">
          {/* section header */}
          <div className="flex items-center gap-2 px-1">
            <BookOpen size={16} style={{ color: 'var(--color-primary)' }} />
            <span className="text-body-sm-bold" style={{ color: 'var(--color-ink)' }}>
              {sec.subject}
            </span>
            <span
              className="text-micro px-1.5 py-0.5 rounded-full font-medium"
              style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}
            >
              {sec.totalErrors} 道错题
            </span>
          </div>

          {/* node cards */}
          {sec.nodes.length === 0 ? (
            <p className="text-caption pl-6" style={{ color: 'var(--color-stone)' }}>
              未找到匹配的知识点
            </p>
          ) : (
            <div className="space-y-2">
              {sec.nodes.map((node) => (
                <div
                  key={node.id}
                  className="card-base !p-3 cursor-pointer transition-shadow"
                  style={{ boxShadow: 'var(--shadow-card)' }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLDivElement).style.boxShadow = 'var(--shadow-card-hover)';
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLDivElement).style.boxShadow = 'var(--shadow-card)';
                  }}
                  onClick={() => onNodeClick?.(node.id, sec.subject)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNodeClick?.(node.id, sec.subject);
                    }
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    {/* left */}
                    <div className="flex-1 min-w-0">
                      {/* name + error count badge */}
                      <div className="flex items-center gap-2 mb-1.5">
                        <span
                          className="text-body-md font-semibold truncate"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          {node.label}
                        </span>
                        {node.errorCount > 0 && (
                          <span
                            className="text-micro px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0"
                            style={{
                              backgroundColor: 'var(--card-tint-rose)',
                              color: 'var(--color-error)',
                            }}
                          >
                            {node.errorCount}
                          </span>
                        )}
                      </div>

                      {/* progress bar */}
                      <div className="flex items-center gap-2 mb-2">
                        <div
                          className="flex-1 h-2 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--color-hairline)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(node.mastery, 100)}%`,
                              backgroundColor: getMasteryColor(node.mastery),
                            }}
                          />
                        </div>
                        <span
                          className="text-micro font-semibold flex-shrink-0"
                          style={{ color: getMasteryColor(node.mastery) }}
                        >
                          {node.mastery}%
                        </span>
                      </div>

                      {/* error category chips + phase label */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {node.categories.slice(0, 3).map((cat) => (
                          <span
                            key={cat}
                            className="text-micro px-1.5 py-0.5 rounded-md font-medium"
                            style={{
                              backgroundColor: 'var(--color-surface)',
                              color: 'var(--color-charcoal)',
                            }}
                          >
                            {ERROR_LABELS[cat] ?? cat}
                          </span>
                        ))}
                        {node.categories.length > 3 && (
                          <span
                            className="text-micro px-1.5 py-0.5 rounded-md font-medium"
                            style={{
                              backgroundColor: 'var(--color-surface)',
                              color: 'var(--color-steel)',
                            }}
                          >
                            +{node.categories.length - 3}
                          </span>
                        )}

                        {node.plan && (
                          <span
                            className="text-micro px-1.5 py-0.5 rounded-full font-medium ml-auto"
                            style={{
                              backgroundColor: PHASE_COLORS[node.plan.phase]?.bg ?? 'var(--color-surface)',
                              color: PHASE_COLORS[node.plan.phase]?.fg ?? 'var(--color-steel)',
                            }}
                          >
                            {PHASE_LABELS[node.plan.phase] ?? node.plan.phase}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* no results after filtering */}
      {sections.length === 0 && query.trim() && (
        <div
          className="flex flex-col items-center py-12 gap-2"
          style={{ color: 'var(--color-steel)' }}
        >
          <Search size={32} strokeWidth={1.5} style={{ color: 'var(--color-muted)' }} />
          <p className="text-body-md">未找到匹配「{query.trim()}」的知识点</p>
        </div>
      )}
    </div>
  );
}
