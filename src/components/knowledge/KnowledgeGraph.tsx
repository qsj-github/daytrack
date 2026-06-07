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

/** 掌握度 → 节点填充色 */
function masteryFill(mastery: number, practiced: boolean): string {
  if (!practiced) return '#94a3b8';
  if (mastery < 60) return '#3b82f6';
  return '#22c55e';
}

/** 掌握度 → 节点描边色 */
function masteryStroke(mastery: number, practiced: boolean): string {
  if (!practiced) return '#64748b';
  if (mastery < 60) return '#2563eb';
  return '#16a34a';
}

/** 根据关联题目数和练习次数计算节点大小 */
function nodeSize(relatedCount: number, practiceCount: number): number {
  const base = 30;
  const questionBonus = Math.min(relatedCount * 2, 20);
  const practiceBonus = Math.min(practiceCount, 20);
  return Math.min(70, base + questionBonus + practiceBonus);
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
      const size = nodeSize(n.relatedQuestions.length, prog?.practiceCount ?? 0);
      const label = n.label.length > 10 ? n.label.slice(0, 9) + '..' : n.label;

      return {
        id: n.id,
        data: { ...n, mastery, practiced },
        style: {
          fill,
          stroke,
          lineWidth: 2,
          size,
          labelText: label,
          labelFontSize: n.level === 0 ? 13 : n.level === 1 ? 12 : 11,
          labelFontWeight: n.level === 0 ? 'bold' : n.level === 1 ? '600' : '400',
          labelFill: practiced && mastery >= 60 ? '#fff' : '#1e293b',
          cursor: 'pointer',
        } as Record<string, unknown>,
      };
    });

    // Build edge data: parent-child (solid) + prerequisite (dashed arrow)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
            } as Record<string, unknown>,
          });
        }
      });
    });

    // Create graph
    const graph = new Graph({
      container,
      width,
      height,
      autoFit: 'view',
      layout: {
        type: 'force',
        preventOverlap: true,
        nodeStrength: -250,
        edgeStrength: 0.5,
        collideStrength: 0.8,
        nodeSpacing: 20,
      },
      node: {
        state: {
          hover: {
            lineWidth: 4,
            shadowColor: 'rgba(0,0,0,0.2)',
            shadowBlur: 10,
          },
          selected: {
            lineWidth: 4,
            stroke: '#3b82f6',
            shadowColor: 'rgba(59,130,246,0.4)',
            shadowBlur: 14,
          },
        },
      },
      edge: {
        state: {
          highlight: {
            lineWidth: 3,
            strokeOpacity: 1,
          },
          dim: {
            strokeOpacity: 0.15,
          },
        },
      },
      data: { nodes, edges },
      behaviors: ['zoom-canvas', 'drag-canvas', 'drag-element'],
    });

    graph.render();
    graphRef.current = graph;

    // Highlight related edges + neighbor nodes on hover
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerenter', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      graph.setElementState(nodeId, 'hover');

      // Highlight connected edges and neighbor nodes
      const relatedEdgeIds = edges
        .filter((e) => e.source === nodeId || e.target === nodeId)
        .map((e) => e.id);
      const neighborIds = new Set<string>();
      relatedEdgeIds.forEach((eid) => {
        const e = edges.find((ed) => ed.id === eid);
        if (e) {
          if (e.source === nodeId) neighborIds.add(e.target);
          else neighborIds.add(e.source);
        }
      });

      relatedEdgeIds.forEach((eid) => graph.setElementState(eid as string, 'highlight'));
      neighborIds.forEach((nid) => {
        if (nid !== selectedRef.current) graph.setElementState(nid as string, 'highlight');
      });

      // Dim non-related
      edges.forEach((e) => {
        if (e.id && !relatedEdgeIds.includes(e.id as string)) graph.setElementState(e.id as string, 'dim');
      });
      nodes.forEach((n) => {
        if (n.id !== nodeId && !neighborIds.has(n.id as string) && n.id !== selectedRef.current) {
          graph.setElementState(n.id as string, 'dim');
        }
      });
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerleave', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      const isSelected = nodeId === selectedRef.current;
      graph.setElementState(nodeId, isSelected ? 'selected' : []);

      // Clear all edge/node dim/highlight states
      edges.forEach((e) => { if (e.id) graph.setElementState(e.id as string, []); });
      nodes.forEach((n) => {
        if (n.id !== selectedRef.current) graph.setElementState(n.id as string, []);
      });
    });

    // Click node → select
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
      onSelectRef.current?.(nodeId);
    });

    // Click canvas → deselect
    graph.on('canvas:click', () => {
      if (selectedRef.current) {
        graph.setElementState(selectedRef.current, []);
        selectedRef.current = null;
        onSelectRef.current?.('');
      }
    });

    // Restore selectedNodeId from props
    if (selectedNodeId && nodeSet.has(selectedNodeId)) {
      selectedRef.current = selectedNodeId;
      graph.setElementState(selectedNodeId, 'selected');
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
          { c: '#22c55e', l: '已掌握 >=60%' },
          { c: '#3b82f6', l: '学习中 <60%' },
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
    </div>
  );
}
