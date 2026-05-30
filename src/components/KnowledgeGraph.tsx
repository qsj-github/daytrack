import { useEffect, useRef, useState } from 'react';
import { Graph, type NodeData, type EdgeData } from '@antv/g6';

// 熟练度 → 颜色映射
function getProficiencyStyle(proficiency: number) {
  if (proficiency < 50) {
    return { fill: '#fff1f0', stroke: '#cf1322' };
  }
  return { fill: '#f6ffed', stroke: '#389e0d' };
}

// 边类型 → 样式
const EDGE_STYLES = {
  DEPENDS: {
    stroke: '#aab7c4',
    lineWidth: 1.5,
    lineDash: undefined as number[] | undefined,
    endArrow: true,
  },
  CROSS_SUBJECT: {
    stroke: '#1677ff',
    lineWidth: 2,
    lineDash: [8, 4],
    endArrow: true,
  },
};

type RelationType = keyof typeof EDGE_STYLES;

interface NodeInfo {
  id: string;
  label: string;
  proficiency: number;
  subject: string;
}

// Mock 数据
const MOCK_DATA = {
  nodes: [
    { id: 'virtual-memory', label: '虚拟内存', proficiency: 85, subject: '操作系统' },
    { id: 'page-replacement', label: '页面置换', proficiency: 45, subject: '操作系统' },
    { id: 'tlb', label: 'TLB快表', proficiency: 30, subject: '操作系统' },
    { id: 'hash-table', label: '散列表', proficiency: 60, subject: '数据结构' },
    { id: 'binary-tree', label: '二叉树', proficiency: 90, subject: '数据结构' },
    { id: 'tcp', label: 'TCP协议', proficiency: 20, subject: '计算机网络' },
    { id: 'ip', label: 'IP协议', proficiency: 55, subject: '计算机网络' },
    { id: 'cache', label: 'Cache缓存', proficiency: 75, subject: '计算机组成' },
    { id: 'pipeline', label: '流水线', proficiency: 40, subject: '计算机组成' },
  ] as NodeInfo[],
  edges: [
    { source: 'virtual-memory', target: 'page-replacement', relationType: 'DEPENDS' as RelationType },
    { source: 'virtual-memory', target: 'tlb', relationType: 'DEPENDS' as RelationType },
    { source: 'page-replacement', target: 'tlb', relationType: 'DEPENDS' as RelationType },
    { source: 'hash-table', target: 'binary-tree', relationType: 'DEPENDS' as RelationType },
    { source: 'tcp', target: 'ip', relationType: 'DEPENDS' as RelationType },
    { source: 'cache', target: 'pipeline', relationType: 'DEPENDS' as RelationType },
    { source: 'cache', target: 'virtual-memory', relationType: 'CROSS_SUBJECT' as RelationType },
    { source: 'tlb', target: 'cache', relationType: 'CROSS_SUBJECT' as RelationType },
  ] as { source: string; target: string; relationType: RelationType }[],
};

function getProficiencyLabel(p: number) {
  if (p >= 80) return { text: '已掌握', color: '#389e0d' };
  if (p >= 50) return { text: '部分掌握', color: '#faad14' };
  return { text: '未掌握', color: '#cf1322' };
}

export default function KnowledgeGraph() {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<Graph | null>(null);
  const [selectedNode, setSelectedNode] = useState<NodeInfo | null>(null);
  const [tasks, setTasks] = useState({ review: false, practice: false });

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const { clientWidth: width, clientHeight: height } = container;

    const nodes: NodeData[] = MOCK_DATA.nodes.map((n) => {
      const { fill, stroke } = getProficiencyStyle(n.proficiency);
      return {
        id: n.id,
        data: { label: n.label, proficiency: n.proficiency, subject: n.subject },
        style: {
          fill,
          stroke,
          lineWidth: 2,
          size: 50,
          labelText: n.label,
          labelFontSize: 14,
          labelFontWeight: 'bold',
          labelFill: '#1a1a1a',
          cursor: 'pointer',
        },
      };
    });

    const edges: EdgeData[] = MOCK_DATA.edges.map((e, i) => {
      const baseStyle = EDGE_STYLES[e.relationType];
      return {
        id: `edge-${i}`,
        source: e.source,
        target: e.target,
        data: { relationType: e.relationType },
        style: { ...baseStyle },
      };
    });

    const graph = new Graph({
      container,
      width,
      height,
      autoFit: 'view',
      layout: {
        type: 'force',
        preventOverlap: true,
        nodeStrength: -200,
        edgeStrength: 0.6,
        collideStrength: 0.8,
      },
      node: {
        state: {
          hover: {
            lineWidth: 4,
            shadowColor: 'rgba(0,0,0,0.25)',
            shadowBlur: 12,
            shadowOffsetX: 2,
            shadowOffsetY: 2,
          },
          selected: {
            lineWidth: 4,
            stroke: '#1677ff',
            shadowColor: 'rgba(22,119,255,0.35)',
            shadowBlur: 16,
          },
        },
      },
      data: { nodes, edges },
      behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element'],
    });

    graph.render();
    graphRef.current = graph;

    // hover 状态
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerenter', (evt: any) => {
      if (evt.target?.id) graph.setElementState(evt.target.id, 'hover');
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:pointerleave', (evt: any) => {
      if (evt.target?.id) {
        const states = evt.target.id === selectedNodeRef.current ? ['selected'] : [];
        graph.setElementState(evt.target.id, states);
      }
    });

    // 点击节点 → 选中
    const selectedNodeRef = { current: null as string | null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.on('node:click', (evt: any) => {
      const nodeId = evt.target?.id;
      if (!nodeId) return;
      const node = MOCK_DATA.nodes.find((n) => n.id === nodeId);
      if (!node) return;

      // 清除旧选中
      if (selectedNodeRef.current && selectedNodeRef.current !== nodeId) {
        graph.setElementState(selectedNodeRef.current, []);
      }
      selectedNodeRef.current = nodeId;
      graph.setElementState(nodeId, ['selected']);
      setSelectedNode(node);
      setTasks({ review: false, practice: false });
    });

    // 点击空白 → 取消选中
    graph.on('canvas:click', () => {
      if (selectedNodeRef.current) {
        graph.setElementState(selectedNodeRef.current, []);
        selectedNodeRef.current = null;
      }
      setSelectedNode(null);
    });

    // 蚂蚁线流动动画
    let offset = 0;
    let rafId: number;
    const crossEdgeIds = MOCK_DATA.edges
      .map((e, i) => (e.relationType === 'CROSS_SUBJECT' ? `edge-${i}` : null))
      .filter(Boolean) as string[];

    const animate = () => {
      offset = (offset + 1) % 12;
      if (!graph.destroyed) {
        graph.updateEdgeData(
          crossEdgeIds.map((id) => ({ id, style: { lineDashOffset: -offset } })),
        );
      }
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    // 自适应 resize
    const handleResize = () => {
      if (!containerRef.current || graph.destroyed) return;
      const { clientWidth, clientHeight } = containerRef.current;
      graph.setSize(clientWidth, clientHeight);
      graph.fitView();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(rafId);
      graph.destroy();
      graphRef.current = null;
    };
  }, []);

  const proficiencyInfo = selectedNode ? getProficiencyLabel(selectedNode.proficiency) : null;

  return (
    <div className="flex w-full h-full min-h-[500px] rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] overflow-hidden">
      {/* 左侧画布 */}
      <div className="flex-1 relative">
        <div ref={containerRef} className="w-full h-full" />
      </div>

      {/* 右侧侧边栏 */}
      <div
        className={`
          flex-shrink-0 w-[320px] border-l border-[var(--color-hairline)]
          bg-[var(--color-surface)] overflow-y-auto
          transition-all duration-300 ease-in-out
          ${selectedNode ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0 w-0 border-l-0'}
        `}
      >
        {selectedNode && proficiencyInfo && (
          <div className="p-5 flex flex-col gap-5">
            {/* 节点标题 */}
            <div>
              <h3 className="text-lg font-bold text-[var(--color-ink)]">{selectedNode.label}</h3>
              <span className="text-sm text-[var(--color-ink-3)]">{selectedNode.subject}</span>
            </div>

            {/* 熟练度 */}
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm"
                style={{ backgroundColor: proficiencyInfo.color }}
              >
                {selectedNode.proficiency}
              </div>
              <div>
                <div className="text-sm font-medium" style={{ color: proficiencyInfo.color }}>
                  {proficiencyInfo.text}
                </div>
                <div className="text-xs text-[var(--color-ink-3)]">熟练度评分</div>
              </div>
            </div>

            {/* 进度条 */}
            <div>
              <div className="flex justify-between text-xs text-[var(--color-ink-3)] mb-1">
                <span>掌握进度</span>
                <span>{selectedNode.proficiency}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--color-hairline)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${selectedNode.proficiency}%`,
                    backgroundColor: proficiencyInfo.color,
                  }}
                />
              </div>
            </div>

            {/* 复习任务 */}
            <div>
              <h4 className="text-sm font-semibold text-[var(--color-ink)] mb-3">复习任务</h4>
              <label className="flex items-center gap-2 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tasks.review}
                  onChange={(e) => setTasks((t) => ({ ...t, review: e.target.checked }))}
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span className="text-sm text-[var(--color-ink-2)]">
                  复习 {selectedNode.label} 核心概念
                </span>
              </label>
              <label className="flex items-center gap-2 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tasks.practice}
                  onChange={(e) => setTasks((t) => ({ ...t, practice: e.target.checked }))}
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span className="text-sm text-[var(--color-ink-2)]">
                  完成 {selectedNode.label} 相关错题
                </span>
              </label>
            </div>

            {/* 操作按钮 */}
            <button
              type="button"
              className="w-full py-2.5 rounded-lg bg-[var(--color-primary)] text-white font-medium text-sm
                         hover:opacity-90 active:scale-[0.98] transition-all"
            >
              开始专项练习
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
