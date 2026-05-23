import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import type { KnowledgeNode, KnowledgeProgress } from '../../types';
import { cn } from '../../utils/cn';

interface Props {
  tree: KnowledgeNode[];
  progress?: KnowledgeProgress[];
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  className?: string;
}

interface LayoutNode {
  node: KnowledgeNode;
  x: number;
  y: number;
  width: number;
}

const NODE_W = 110;
const NODE_H = 32;
const LEVEL_GAP = 72;
const NODE_GAP = 14;
const SVG_BG = '#f8fafc';

/** 难度 → 节点配色 */
const DIFF_COLORS: Record<string, { fill: string; stroke: string }> = {
  easy: { fill: '#dcfce7', stroke: '#4ade80' },
  medium: { fill: '#e0f2fe', stroke: '#38bdf8' },
  hard: { fill: '#fce7f3', stroke: '#f472b6' },
};

function masteryColor(mastery: number): string {
  if (mastery >= 80) return '#16a34a';
  if (mastery >= 60) return '#2563eb';
  if (mastery >= 40) return '#d97706';
  return '#dc2626';
}

export function KnowledgeGraph({
  tree,
  progress = [],
  selectedNodeId = null,
  onSelectNode,
  className,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);

  // progress lookup
  const progressMap = useMemo(() => {
    const m = new Map<string, KnowledgeProgress>();
    progress.forEach((p) => m.set(p.nodeId, p));
    return m;
  }, [progress]);

  // tree index
  const nodeMap = useMemo(() => {
    const m = new Map<string, KnowledgeNode>();
    tree.forEach((n) => m.set(n.id, n));
    return m;
  }, [tree]);

  // layout
  const layout = useMemo(() => {
    const roots = tree.filter((n) => n.parentId === null);
    const byParent = new Map<string, KnowledgeNode[]>();
    tree.forEach((n) => {
      if (n.parentId) {
        const arr = byParent.get(n.parentId) || [];
        arr.push(n);
        byParent.set(n.parentId, arr);
      }
    });

    const subtreeW = (id: string): number => {
      const kids = byParent.get(id);
      if (!kids || kids.length === 0) return NODE_W;
      return kids.reduce((s, k) => s + subtreeW(k.id), 0)
        + (kids.length - 1) * NODE_GAP;
    };

    const nodes: LayoutNode[] = [];
    const placed = new Map<string, LayoutNode>();

    const lay = (id: string, cx: number, depth: number) => {
      const nd = nodeMap.get(id);
      if (!nd) return;
      const x = cx - NODE_W / 2;
      const y = depth * LEVEL_GAP + 20;
      const w = subtreeW(id);
      const ln: LayoutNode = { node: nd, x, y, width: w };
      nodes.push(ln);
      placed.set(id, ln);

      const kids = byParent.get(id);
      if (!kids) return;
      let acc = cx - w / 2;
      for (const kid of kids) {
        const kw = subtreeW(kid.id);
        lay(kid.id, acc + kw / 2, depth + 1);
        acc += kw + NODE_GAP;
      }
    };

    let startX = 0;
    for (const r of roots) {
      const rw = subtreeW(r.id);
      lay(r.id, startX + rw / 2, 0);
      startX += rw + NODE_GAP * 3;
    }

    // prerequisite edges
    const prereqEdges: { from: string; to: string }[] = [];
    tree.forEach((n) => {
      if (!n.prerequisites) return;
      for (const pid of n.prerequisites) {
        if (placed.has(pid) && placed.has(n.id)) {
          prereqEdges.push({ from: pid, to: n.id });
        }
      }
    });

    return { nodes, placed, prereqEdges };
  }, [tree, nodeMap]);

  // SVG dimensions
  const dims = useMemo(() => {
    if (layout.nodes.length === 0) return { w: 600, h: 400 };
    let maxX = 0, maxY = 0;
    layout.nodes.forEach((n) => {
      maxX = Math.max(maxX, n.x + NODE_W + 20);
      maxY = Math.max(maxY, n.y + NODE_H + 20);
    });
    return { w: maxX, h: maxY };
  }, [layout]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  // auto-fit on mount / data change
  useEffect(() => {
    if (!svgRef.current) return;
    const el = svgRef.current.parentElement;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const z = Math.min(1.2, Math.min(cw / (dims.w + 40), ch / (dims.h + 40)));
    setZoom(z);
    setPan({ x: Math.max(0, (cw - dims.w * z) / 2), y: 20 });
  }, [dims]);

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const d = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Math.min(2.5, Math.max(0.15, z + d)));
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as Element).closest('.kg-node')) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
  }, [pan]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.px + (e.clientX - dragRef.current.sx),
      y: dragRef.current.py + (e.clientY - dragRef.current.sy),
    });
  }, []);

  const onMouseUp = useCallback(() => { dragRef.current = null; }, []);

  // connections: parent→child (solid) + prerequisite (dashed)
  const edges = useMemo(() => {
    const result: { d: string; dashed: boolean; id: string }[] = [];
    layout.nodes.forEach((ln) => {
      if (!ln.node.parentId) return;
      const parent = layout.placed.get(ln.node.parentId);
      if (!parent) return;
      const x1 = parent.x + NODE_W / 2;
      const y1 = parent.y + NODE_H;
      const x2 = ln.x + NODE_W / 2;
      const y2 = ln.y;
      const my = (y1 + y2) / 2;
      result.push({
        d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`,
        dashed: false,
        id: `p-${parent.node.id}-${ln.node.id}`,
      });
    });
    layout.prereqEdges.forEach(({ from, to }) => {
      const a = layout.placed.get(from);
      const b = layout.placed.get(to);
      if (!a || !b) return;
      const x1 = a.x + NODE_W / 2;
      const y1 = a.y + NODE_H / 2;
      const x2 = b.x + NODE_W / 2;
      const y2 = b.y + NODE_H / 2;
      const mx = (x1 + x2) / 2;
      result.push({
        d: `M${x1},${y1} Q${mx},${y1} ${mx},${(y1 + y2) / 2} Q${mx},${y2} ${x2},${y2}`,
        dashed: true,
        id: `r-${from}-${to}`,
      });
    });
    return result;
  }, [layout]);

  if (tree.length === 0) {
    return (
      <div className={cn('flex items-center justify-center h-64 text-gray-400 text-sm', className)}>
        暂无知识节点数据
      </div>
    );
  }

  return (
    <div
      className={cn('relative w-full h-full overflow-hidden rounded-xl', className)}
      style={{ background: SVG_BG }}
    >
      {/* legend */}
      <div className="absolute top-3 right-3 bg-white/90 dark:bg-gray-800/90 rounded-lg px-3 py-2 text-xs space-y-1 z-10 border border-gray-100 dark:border-gray-700">
        <div className="font-bold text-gray-500 dark:text-gray-400 mb-1">图例</div>
        {[
          { c: '#16a34a', l: '熟练 ≥80%' },
          { c: '#2563eb', l: '掌握 60-79%' },
          { c: '#d97706', l: '一般 40-59%' },
          { c: '#dc2626', l: '薄弱 <40%' },
        ].map(({ c, l }) => (
          <div key={l} className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 rounded-full" style={{ background: c }} />
            <span className="text-gray-600 dark:text-gray-300">{l}</span>
          </div>
        ))}
        <div className="border-t border-gray-200 dark:border-gray-600 my-1" />
        <div className="flex items-center gap-2">
          <svg width="20" height="6"><line x1="0" y1="3" x2="20" y2="3" stroke="#94a3b8" strokeWidth="2" /></svg>
          <span className="text-gray-600 dark:text-gray-300">父子关系</span>
        </div>
        <div className="flex items-center gap-2">
          <svg width="20" height="6"><line x1="0" y1="3" x2="20" y2="3" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="3 2" /></svg>
          <span className="text-gray-600 dark:text-gray-300">前置依赖</span>
        </div>
      </div>

      {/* zoom controls */}
      <div className="absolute bottom-3 right-3 flex items-center gap-1 z-10">
        <button
          onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))}
          className="w-7 h-7 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-sm"
        >+</button>
        <span className="text-xs text-gray-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.max(0.15, z - 0.15))}
          className="w-7 h-7 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-sm"
        >-</button>
        <button
          onClick={() => { setZoom(1); setPan({ x: 0, y: 20 }); }}
          className="w-7 h-7 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs"
        >1:1</button>
      </div>

      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        className="cursor-grab active:cursor-grabbing select-none"
      >
        <defs>
          <filter id="kg-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="2" floodOpacity="0.1" />
          </filter>
          <marker id="kg-arrow" viewBox="0 0 10 7" refX="10" refY="3.5" markerWidth="8" markerHeight="6" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#f59e0b" />
          </marker>
          <marker id="kg-arrow-sel" viewBox="0 0 10 7" refX="10" refY="3.5" markerWidth="8" markerHeight="6" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#3b82f6" />
          </marker>
        </defs>

        <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>
          {/* edges */}
          {edges.map((e) => (
            <path
              key={e.id}
              d={e.d}
              fill="none"
              stroke={e.dashed ? '#f59e0b' : '#cbd5e1'}
              strokeWidth={e.dashed ? 1.5 : 2}
              strokeDasharray={e.dashed ? '5 3' : undefined}
              opacity={e.dashed ? 0.55 : 0.45}
              markerEnd={e.dashed ? 'url(#kg-arrow)' : undefined}
            />
          ))}

          {/* nodes */}
          {layout.nodes.map((ln) => {
            const n = ln.node;
            const sel = n.id === selectedNodeId;
            const hov = n.id === hover;
            const prog = progressMap.get(n.id);
            const dc = DIFF_COLORS[n.difficulty] || DIFF_COLORS.medium;
            const isLeaf = !tree.some((c) => c.parentId === n.id);
            const fill = prog && prog.practiceCount > 0
              ? masteryColor(prog.mastery)
              : dc.fill;
            const stroke = sel ? '#3b82f6' : hov ? '#6366f1' : dc.stroke;
            const sw = sel ? 2.5 : hov ? 2 : 1.5;
            const r = isLeaf ? 5 : 8;
            const fs = n.level === 0 ? 13 : n.level === 1 ? 11.5 : 10.5;
            const fw = n.level === 0 ? 700 : n.level === 1 ? 600 : 400;

            return (
              <g
                key={n.id}
                className="kg-node"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
                onClick={(e) => { e.stopPropagation(); onSelectNode?.(n.id); }}
              >
                <rect
                  x={ln.x}
                  y={ln.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx={r}
                  ry={r}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={sw}
                  filter={sel || hov ? 'url(#kg-shadow)' : undefined}
                  style={{ transition: 'all 0.15s ease' }}
                />
                <text
                  x={ln.x + NODE_W / 2}
                  y={ln.y + NODE_H / 2 + 1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={sel || (prog && prog.practiceCount > 0 && prog.mastery >= 60) ? '#fff' : '#334155'}
                  fontSize={fs}
                  fontWeight={fw}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {n.label.length > 9 ? n.label.slice(0, 8) + '..' : n.label}
                </text>
                {prog && prog.practiceCount > 0 && (
                  <text
                    x={ln.x + NODE_W / 2}
                    y={ln.y + NODE_H + 12}
                    textAnchor="middle"
                    fontSize={9}
                    fill="#94a3b8"
                    style={{ pointerEvents: 'none' }}
                  >
                    {prog.mastery}%
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
