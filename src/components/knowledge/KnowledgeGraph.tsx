import { useEffect, useRef, useMemo } from 'react';
import { Graph, type NodeData, type EdgeData } from '@antv/g6';
import type { KnowledgeNode } from '@/types';
import { cn } from '@/utils/cn';

/** 节点掌握度信息（来源：knowledgeGraphService.getAllNodeMastery 聚合） */
export interface NodeMasteryInfo {
  /** 0-100 */
  mastery: number;
  practiced: boolean;
  /** 关联题量（决定节点大小加成） */
  totalQuestions: number;
}

export type NodeMasteryMap = Map<string, NodeMasteryInfo>;

interface Props {
  tree: KnowledgeNode[];
  masteryMap?: NodeMasteryMap;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  className?: string;
}

function masteryFill(mastery: number, practiced: boolean): string {
  if (!practiced) return '#94a3b8';
  if (mastery < 20) return '#dc2626';
  if (mastery < 40) return '#ea580c';
  if (mastery < 60) return '#ca8a04';
  if (mastery < 80) return '#16a34a';
  return '#059669';
}

function masteryStroke(mastery: number, practiced: boolean): string {
  if (!practiced) return '#475569';
  if (mastery < 20) return '#991b1b';
  if (mastery < 40) return '#9a3412';
  if (mastery < 60) return '#854d0e';
  if (mastery < 80) return '#166534';
  return '#065f46';
}

function nodeSize(level: number, relatedCount: number): number {
  const baseByLevel = [56, 42, 34];
  const base = baseByLevel[level] ?? 34;
  const bonus = Math.min(relatedCount * 2, 16);
  return base + bonus;
}

function buildGraphData(tree: KnowledgeNode[], masteryMap: NodeMasteryMap) {
  const nodes: NodeData[] = tree.map((n): NodeData => {
    const info = masteryMap.get(n.id);
    const practiced = info?.practiced ?? false;
    const mastery = practiced ? (info?.mastery ?? 0) : 0;
    const fill = masteryFill(mastery, practiced);
    const stroke = masteryStroke(mastery, practiced);
    const size = nodeSize(n.level, info?.totalQuestions ?? 0);
    const label = (n.label || '').length > 12 ? n.label.slice(0, 11) + '..' : (n.label || '');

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

  const edges: EdgeData[] = [];
  const nodeSet = new Set(tree.map((n) => n.id));

  tree.forEach((n) => {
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

    (n.prerequisites || []).forEach((preId) => {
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

  return { nodes, edges, nodeSet };
}

export function KnowledgeGraph({
  tree,
  masteryMap,
  selectedNodeId = null,
  onSelectNode,
  className,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<Graph | null>(null);
  const selectedRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  const treeDataRef = useRef<{ nodes: NodeData[]; edges: EdgeData[]; nodeSet: Set<string> } | null>(null);

  const mMap = useMemo<NodeMasteryMap>(() => masteryMap ?? new Map(), [masteryMap]);

  useEffect(() => {
    if (!containerRef.current || tree.length === 0) return;

    const container = containerRef.current;
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;

    let destroyed = false;
    let rafId = 0;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const { nodes, edges, nodeSet } = buildGraphData(tree, mMap);
    treeDataRef.current = { nodes, edges, nodeSet };

    const preEdgeIds = edges
      .filter((e) => typeof e.id === 'string' && e.id.startsWith('pre-'))
      .map((e) => e.id as string);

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

    // G6 v5 的 render() 为异步（dagre 布局 + 绘制）。若组件卸载或 tree 变化触发
    // 旧图销毁时其异步布局续体仍在执行，销毁后续体访问 context 会抛出
    // "Cannot read properties of undefined (reading 'draw')" 的未处理拒绝。
    // 图已销毁、续体无意义，挂 catch 吞掉该拒绝（G6 5.1.1 已知行为）。
    graph.render().catch(() => {
      /* 图销毁期间异步布局续体抛错：忽略 */
    });
    graphRef.current = graph;

    const safeGraph = (): Graph | null => {
      if (destroyed || graph.destroyed) return null;
      return graph;
    };

    const applyFocusContext = (focusNodeId: string | null) => {
      const g = safeGraph();
      if (!g) return;

      if (!focusNodeId) {
        edges.forEach((e) => { if (e.id) g.setElementState(e.id as string, []); });
        nodes.forEach((n) => {
          if (n.id !== selectedRef.current) g.setElementState(n.id as string, []);
        });
        return;
      }

      const connectedEdgeIds = new Set<string>();
      const neighborIds = new Set<string>();

      edges.forEach((e) => {
        if (e.source === focusNodeId || e.target === focusNodeId) {
          connectedEdgeIds.add(e.id as string);
          const other = e.source === focusNodeId ? e.target : e.source;
          neighborIds.add(other as string);
        }
      });

      edges.forEach((e) => {
        if (!e.id) return;
        g.setElementState(e.id as string, connectedEdgeIds.has(e.id as string) ? 'highlight' : 'dim');
      });
      nodes.forEach((n) => {
        if (!n.id) return;
        if (n.id === focusNodeId) {
          g.setElementState(n.id as string, 'hover');
        } else if (neighborIds.has(n.id as string)) {
          g.setElementState(n.id as string, []);
        } else if (n.id === selectedRef.current) {
          g.setElementState(n.id as string, 'selected');
        } else {
          g.setElementState(n.id as string, 'dim');
        }
      });
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerenter', (evt: any) => {
      if (destroyed) return;
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      applyFocusContext(nodeId);
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerleave', (_evt: any) => {
      if (destroyed) return;
      applyFocusContext(selectedRef.current);
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:click', (evt: any) => {
      if (destroyed) return;
      const nodeId = evt.target?.id;
      if (!nodeId) return;

      if (selectedRef.current && selectedRef.current !== nodeId) {
        graph.setElementState(selectedRef.current, []);
      }
      selectedRef.current = nodeId;
      graph.setElementState(nodeId, 'selected');
      applyFocusContext(nodeId);
      onSelectRef.current?.(nodeId);
    });

    graph.on('canvas:click', () => {
      if (destroyed) return;
      if (selectedRef.current) {
        graph.setElementState(selectedRef.current, []);
        selectedRef.current = null;
        applyFocusContext(null);
        onSelectRef.current?.('');
      }
    });

    if (selectedNodeId && nodeSet.has(selectedNodeId)) {
      selectedRef.current = selectedNodeId;
      graph.setElementState(selectedNodeId, 'selected');
      applyFocusContext(selectedNodeId);
    }

    let offset = 0;

    const animate = () => {
      if (destroyed || graph.destroyed) return;
      offset = (offset + 1) % 12;
      try {
        graph.updateEdgeData(
          preEdgeIds.map((id) => ({ id, style: { lineDashOffset: -offset } })),
        );
      } catch {
        return;
      }
      rafId = requestAnimationFrame(animate);
    };
    if (preEdgeIds.length > 0) {
      rafId = requestAnimationFrame(animate);
    }

    const handleResize = () => {
      if (destroyed || !containerRef.current || graph.destroyed) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (destroyed || !containerRef.current || graph.destroyed) return;
        const { clientWidth: cw, clientHeight: ch } = containerRef.current;
        if (cw === 0 || ch === 0) return;
        try {
          graph.setSize(cw, ch);
          graph.fitView();
        } catch {
          // ignore errors on destroyed graph
        }
      }, 100);
    };
    window.addEventListener('resize', handleResize);

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(container);

    return () => {
      destroyed = true;
      window.removeEventListener('resize', handleResize);
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      if (preEdgeIds.length > 0 && rafId) {
        cancelAnimationFrame(rafId);
      }
      treeDataRef.current = null;
      try {
        graph.destroy();
      } catch {
        // already destroyed
      }
      graphRef.current = null;
      selectedRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || graph.destroyed) return;

    const updates: NodeData[] = tree.map((n) => {
      const info = mMap.get(n.id);
      const practiced = info?.practiced ?? false;
      const mastery = practiced ? (info?.mastery ?? 0) : 0;
      return {
        id: n.id,
        style: {
          fill: masteryFill(mastery, practiced),
          stroke: masteryStroke(mastery, practiced),
        },
      };
    });

    try {
      graph.updateNodeData(updates);
    } catch {
      // ignore
    }
  }, [mMap, tree]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || graph.destroyed) return;
    const data = treeDataRef.current;
    if (!data) return;
    const nodeSet = data.nodeSet;

    if (selectedRef.current && selectedRef.current !== selectedNodeId) {
      try {
        graph.setElementState(selectedRef.current, []);
      } catch {
        // ignore
      }
    }
    if (selectedNodeId && nodeSet.has(selectedNodeId)) {
      selectedRef.current = selectedNodeId;
      try {
        graph.setElementState(selectedNodeId, 'selected');
      } catch {
        // ignore
      }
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
      <div ref={containerRef} className="w-full h-full" />

      <div
        className="absolute top-3 right-3 rounded-lg px-3 py-2 text-xs space-y-1 z-10
                    bg-white/90 dark:bg-gray-800/90 border border-gray-100 dark:border-gray-700"
      >
        <div className="font-bold text-gray-500 dark:text-gray-400 mb-1">图例</div>
        {[
          { c: '#059669', l: '熟练 >=80%' },
          { c: '#16a34a', l: '较好 60-79%' },
          { c: '#ca8a04', l: '初步 40-59%' },
          { c: '#ea580c', l: '薄弱 20-39%' },
          { c: '#dc2626', l: '不会 <20%' },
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

      <div className="absolute bottom-3 left-3 text-xs text-gray-400 z-10">
        悬停节点高亮关联 · 点击节点查看详情 · 滚轮缩放 · 拖拽平移
      </div>
    </div>
  );
}
