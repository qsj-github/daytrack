import { useEffect, useRef, useCallback } from 'react';
import { Graph, type NodeData, type EdgeData } from '@antv/g6';
import type { KnowledgeNode, KnowledgeProgress } from '@/types';
import { cn } from '@/utils/cn';

interface Props {
  tree: KnowledgeNode[];
  progress?: KnowledgeProgress[];
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  className?: string;
}

/** 掌握度 → 节点填充色 (6 级渐变，高饱和度) */
function masteryFill(mastery: number, practiced: boolean): string {
  if (!practiced) return '#94a3b8';           // 灰色 — 未练习
  if (mastery < 20) return '#dc2626';         // 红色 — 几乎不会 (更饱和)
  if (mastery < 40) return '#ea580c';         // 橙色 — 薄弱 (更饱和)
  if (mastery < 60) return '#ca8a04';         // 金色 — 初步掌握 (更鲜明)
  if (mastery < 80) return '#16a34a';         // 绿色 — 较好 (更饱和)
  return '#059669';                            // 深翠绿 — 熟练 (更鲜明)
}

/** 掌握度 → 节点描边色 (更深更明显) */
function masteryStroke(mastery: number, practiced: boolean): string {
  if (!practiced) return '#475569';
  if (mastery < 20) return '#991b1b';
  if (mastery < 40) return '#9a3412';
  if (mastery < 60) return '#854d0e';
  if (mastery < 80) return '#166534';
  return '#065f46';
}

/** 根据层级和关联题目数计算节点大小 (加大尺寸) */
function nodeSize(level: number, relatedCount: number): number {
  const baseByLevel = [56, 42, 34]; // 根 → 章 → 节 (加大)
  const base = baseByLevel[level] ?? 34;
  const bonus = Math.min(relatedCount * 2, 16);
  return base + bonus;
}

/** 根据层级计算 dagre rankSep — 层级越高间距越大 */
function rankSepForLevel(_level: number): number {
  return 100; // 统一 100px，dagre 只看 edge 跨度
}

export function KnowledgeGraph({
  tree,
  progress = [],
  selectedNodeId = null,
  onSelectNode,
  className,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<Graph | null>(null);
  const selectedRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  // progress map for quick lookup
  const progressMap = useCallback(() => {
    const m = new Map<string, KnowledgeProgress>();
    progress.forEach((p) => m.set(p.nodeId, p));
    return m;
  }, [progress]);

  useEffect(() => {
    if (!containerRef.current || tree.length === 0) return;

    const container = containerRef.current;
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;

    const pMap = progressMap();

    // Build node data
    const nodes: NodeData[] = tree.map((n): NodeData => {
      const prog = pMap.get(n.id);
      const practiced = !!prog && prog.practiceCount > 0;
      const mastery = prog?.mastery ?? 0;
      const fill = masteryFill(mastery, practiced);
      const stroke = masteryStroke(mastery, practiced);
      const size = nodeSize(n.level, n.relatedQuestions.length);
      const label = n.label.length > 12 ? n.label.slice(0, 11) + '..' : n.label;

      return {
        id: n.id,
        data: { ...n, mastery, practiced },
        style: {
          fill,
          stroke,
          lineWidth: 3,
          size,
          labelText: label,
          labelFontSize: n.level === 0 ? 15 : n.level === 1 ? 13 : 12,
          labelFontWeight: n.level === 0 ? 'bold' : n.level === 1 ? '700' : '600',
          labelFill: '#0f172a',
          labelPlacement: 'bottom' as const,
          labelOffsetY: 10,
          labelBackground: true,
          labelBackgroundFill: '#ffffff',
          labelBackgroundOpacity: 0.95,
          labelBackgroundRadius: 6,
          labelPadding: [3, 8],
          cursor: 'pointer',
        } as Record<string, unknown>,
      };
    });

    // Build edge data: parent-child (solid) + prerequisite (dashed arrow)
    const edges: EdgeData[] = [];
    const nodeSet = new Set(tree.map((n) => n.id));

    tree.forEach((n) => {
      // Parent-child edges
      if (n.parentId && nodeSet.has(n.parentId)) {
        edges.push({
          id: `pc-${n.parentId}-${n.id}`,
          source: n.parentId,
          target: n.id,
          style: {
            stroke: '#cbd5e1',
            lineWidth: 2,
            endArrow: false,
            type: 'cubic-vertical' as const,
          } as Record<string, unknown>,
        });
      }
      // Prerequisite edges
      n.prerequisites.forEach((preId) => {
        if (nodeSet.has(preId)) {
          edges.push({
            id: `pre-${preId}-${n.id}`,
            source: preId,
            target: n.id,
            style: {
              stroke: '#f59e0b',
              lineWidth: 1.5,
              lineDash: [6, 4],
              endArrow: {
                type: 'vee',
                size: 8,
                fill: '#f59e0b',
              },
              type: 'cubic-vertical' as const,
            } as Record<string, unknown>,
          });
        }
      });
    });

    // Create graph with dagre hierarchical layout
    const graph = new Graph({
      container,
      width,
      height,
      autoFit: 'view',
      layout: {
        type: 'dagre',
        rankdir: 'TB',
        align: 'UL',
        nodesep: 60,
        ranksep: 100,
      },
      node: {
        state: {
          hover: {
            lineWidth: 5,
            shadowColor: 'rgba(0,0,0,0.35)',
            shadowBlur: 16,
            shadowOffsetX: 2,
            shadowOffsetY: 2,
          },
          selected: {
            lineWidth: 5,
            stroke: '#3b82f6',
            shadowColor: 'rgba(59,130,246,0.6)',
            shadowBlur: 20,
            shadowOffsetX: 2,
            shadowOffsetY: 2,
          },
          dim: {
            opacity: 0.15,
          },
        },
      },
      edge: {
        state: {
          highlight: {
            lineWidth: 4,
            strokeOpacity: 1,
          },
          dim: {
            strokeOpacity: 0.08,
            opacity: 0.08,
          },
        },
      },
      data: { nodes, edges },
      behaviors: ['zoom-canvas', 'drag-canvas', 'drag-element'],
    });

    graph.render();
    graphRef.current = graph;

    /** 将 focus+context 状态应用到所有节点/边 */
    const applyFocusContext = (focusNodeId: string | null) => {
      if (!focusNodeId) {
        // Clear all states
        edges.forEach((e) => { if (e.id) graph.setElementState(e.id as string, []); });
        nodes.forEach((n) => {
          if (n.id !== selectedRef.current) graph.setElementState(n.id as string, []);
        });
        return;
      }

      // Find connected edges and neighbor nodes
      const connectedEdgeIds = new Set<string>();
      const neighborIds = new Set<string>();

      edges.forEach((e) => {
        if (e.source === focusNodeId || e.target === focusNodeId) {
          connectedEdgeIds.add(e.id as string);
          const other = e.source === focusNodeId ? e.target : e.source;
          neighborIds.add(other as string);
        }
      });

      // Apply states
      edges.forEach((e) => {
        if (!e.id) return;
        graph.setElementState(e.id as string, connectedEdgeIds.has(e.id as string) ? 'highlight' : 'dim');
      });
      nodes.forEach((n) => {
        if (!n.id) return;
        if (n.id === focusNodeId) {
          graph.setElementState(n.id as string, 'hover');
        } else if (neighborIds.has(n.id as string)) {
          // neighbor — keep visible
          graph.setElementState(n.id as string, []);
        } else if (n.id === selectedRef.current) {
          graph.setElementState(n.id as string, 'selected');
        } else {
          graph.setElementState(n.id as string, 'dim');
        }
      });
    };

    // Hover node → focus+context
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerenter', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      applyFocusContext(nodeId);
    });

    // Leave node → restore
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerleave', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      // If there's a selected node, restore focus to it; otherwise clear
      applyFocusContext(selectedRef.current);
    });

    // Click node → select + focus
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:click', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;

      // Clear previous selection
      if (selectedRef.current && selectedRef.current !== nodeId) {
        graph.setElementState(selectedRef.current, []);
      }
      selectedRef.current = nodeId;
      graph.setElementState(nodeId, 'selected');
      applyFocusContext(nodeId);
      onSelectRef.current?.(nodeId);
    });

    // Click canvas → deselect
    graph.on('canvas:click', () => {
      if (selectedRef.current) {
        graph.setElementState(selectedRef.current, []);
        selectedRef.current = null;
        applyFocusContext(null);
        onSelectRef.current?.('');
      }
    });

    // Restore selectedNodeId from props
    if (selectedNodeId && nodeSet.has(selectedNodeId)) {
      selectedRef.current = selectedNodeId;
      graph.setElementState(selectedNodeId, 'selected');
      applyFocusContext(selectedNodeId);
    }

    // Ant-line animation for prerequisite edges
    let offset = 0;
    let rafId: number;
    const preEdgeIds = edges
      .filter((e) => typeof e.id === 'string' && e.id.startsWith('pre-'))
      .map((e) => e.id as string);

    const animate = () => {
      offset = (offset + 1) % 12;
      if (!graph.destroyed) {
        graph.updateEdgeData(
          preEdgeIds.map((id) => ({ id, style: { lineDashOffset: -offset } })),
        );
      }
      rafId = requestAnimationFrame(animate);
    };
    if (preEdgeIds.length > 0) {
      rafId = requestAnimationFrame(animate);
    }

    // Resize observer
    const handleResize = () => {
      if (!containerRef.current || graph.destroyed) return;
      const { clientWidth, clientHeight } = containerRef.current;
      graph.setSize(clientWidth, clientHeight);
      graph.fitView();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (preEdgeIds.length > 0) cancelAnimationFrame(rafId);
      graph.destroy();
      graphRef.current = null;
      selectedRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, progress]);

  // Sync external selectedNodeId
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || graph.destroyed) return;
    const nodeSet = new Set(tree.map((n) => n.id));

    if (selectedRef.current && selectedRef.current !== selectedNodeId) {
      graph.setElementState(selectedRef.current, []);
    }
    if (selectedNodeId && nodeSet.has(selectedNodeId)) {
      selectedRef.current = selectedNodeId;
      graph.setElementState(selectedNodeId, 'selected');
    } else {
      selectedRef.current = null;
    }
  }, [selectedNodeId, tree]);

  if (tree.length === 0) {
    return (
      <div
        className={cn(
          'flex items-center justify-center h-64 text-[var(--color-ink-3)] text-sm',
          className,
        )}
      >
        暂无知识节点数据
      </div>
    );
  }

  return (
    <div className={cn('relative w-full h-full rounded-xl overflow-hidden', className)}>
      {/* G6 canvas */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Legend */}
      <div
        className="absolute top-3 right-3 rounded-lg px-3 py-2 text-xs space-y-1 z-10
                    bg-white/90 dark:bg-gray-800/90 border border-gray-100 dark:border-gray-700"
      >
        <div className="font-bold text-gray-500 dark:text-gray-400 mb-1">图例</div>
        {[
          { c: '#10b981', l: '熟练 >=80%' },
          { c: '#22c55e', l: '较好 60-79%' },
          { c: '#eab308', l: '初步 40-59%' },
          { c: '#f97316', l: '薄弱 20-39%' },
          { c: '#ef4444', l: '不会 <20%' },
          { c: '#94a3b8', l: '未练习' },
        ].map(({ c, l }) => (
          <div key={l} className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 rounded-full" style={{ background: c }} />
            <span className="text-gray-600 dark:text-gray-300">{l}</span>
          </div>
        ))}
        <div className="border-t border-gray-200 dark:border-gray-600 my-1" />
        <div className="flex items-center gap-2">
          <svg width="20" height="6">
            <line x1="0" y1="3" x2="20" y2="3" stroke="#cbd5e1" strokeWidth="2" />
          </svg>
          <span className="text-gray-600 dark:text-gray-300">父子关系</span>
        </div>
        <div className="flex items-center gap-2">
          <svg width="20" height="6">
            <line
              x1="0"
              y1="3"
              x2="20"
              y2="3"
              stroke="#f59e0b"
              strokeWidth="1.5"
              strokeDasharray="3 2"
            />
          </svg>
          <span className="text-gray-600 dark:text-gray-300">前置依赖</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-full border-2 border-blue-500" />
          <span className="text-gray-600 dark:text-gray-300">节点大小=关联题量</span>
        </div>
      </div>

      {/* Interaction hint */}
      <div className="absolute bottom-3 left-3 text-xs text-gray-400 z-10">
        悬停节点高亮关联 · 点击节点查看详情 · 滚轮缩放 · 拖拽平移
      </div>
    </div>
  );
}
