import { memo, useMemo } from 'react';
import type { ErrorGeneCategory } from '@/types';

/* ============================================================
 * 六维能力雷达图 — 纯 SVG
 * ============================================================ */

export interface RadarDataPoint {
  dimension: string;
  score: number;   // 0-100
  color?: string;
}

interface RadarChartProps {
  data: RadarDataPoint[];
  size?: number;
  className?: string;
}

/* ---------- 几何辅助 ---------- */

const DEG = Math.PI / 180;
const LEVELS = 5;
const VERTICES = 6;
/** 第一个顶点在正上方 (-90°) */
const ANGLE_OFFSET = -90;

function vertexAngle(i: number): number {
  return (ANGLE_OFFSET + i * (360 / VERTICES)) * DEG;
}

function pointOnCircle(cx: number, cy: number, r: number, angle: number) {
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

function hexPath(cx: number, cy: number, r: number): string {
  const pts = Array.from({ length: VERTICES }, (_, i) =>
    pointOnCircle(cx, cy, r, vertexAngle(i)),
  );
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + 'Z';
}

function dataPolygonPath(
  cx: number,
  cy: number,
  radius: number,
  scores: number[],
): string {
  const pts = scores.map((score, i) => {
    const r = (score / 100) * radius;
    return pointOnCircle(cx, cy, r, vertexAngle(i));
  });
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + 'Z';
}

/** 根据顶点位置决定 text-anchor */
function anchorForIndex(i: number): 'start' | 'middle' | 'end' {
  // 0=top, 1=top-right, 2=bottom-right, 3=bottom, 4=bottom-left, 5=top-left
  if (i === 0 || i === 3) return 'middle';
  if (i === 1 || i === 2) return 'start';
  return 'end';
}

/* ---------- 组件 ---------- */

export const RadarChart = memo<RadarChartProps>(function RadarChart({
  data,
  size = 280,
  className,
}) {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 40; // 留标签空间
  const step = radius / LEVELS;

  const scores = useMemo(() => data.map((d) => d.score), [data]);

  /* 网格多边形 */
  const gridPaths = useMemo(
    () => Array.from({ length: LEVELS }, (_, i) => hexPath(cx, cy, step * (i + 1))),
    [cx, cy, step],
  );

  /* 轴线 */
  const axes = useMemo(
    () =>
      Array.from({ length: VERTICES }, (_, i) => {
        const p = pointOnCircle(cx, cy, radius, vertexAngle(i));
        return { x1: cx, y1: cy, x2: p.x, y2: p.y };
      }),
    [cx, cy, radius],
  );

  /* 数据多边形路径 */
  const polygonD = useMemo(
    () => dataPolygonPath(cx, cy, radius, scores),
    [cx, cy, radius, scores],
  );

  /* 标签定位 */
  const labels = useMemo(
    () =>
      data.map((d, i) => {
        const labelR = radius + 18;
        const p = pointOnCircle(cx, cy, labelR, vertexAngle(i));
        return { ...p, anchor: anchorForIndex(i), text: d.dimension };
      }),
    [cx, cy, radius, data],
  );

  /* 数据点坐标 */
  const dots = useMemo(
    () =>
      data.map((d, i) => {
        const r = (d.score / 100) * radius;
        const p = pointOnCircle(cx, cy, r, vertexAngle(i));
        return { ...p, score: d.score, color: d.color };
      }),
    [cx, cy, radius, data],
  );

  /* 分数标签偏移 */
  function scoreOffset(i: number): { dx: number; dy: number; anchor: 'start' | 'middle' | 'end' } {
    if (i === 0) return { dx: 8, dy: -4, anchor: 'start' };
    if (i === 3) return { dx: 8, dy: 12, anchor: 'start' };
    if (i === 1 || i === 2) return { dx: 8, dy: 4, anchor: 'start' };
    return { dx: -8, dy: 4, anchor: 'end' };
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      role="img"
      aria-label="六维能力雷达图"
    >
      {/* 同心六边形网格 */}
      {gridPaths.map((d, i) => (
        <path
          key={`grid-${i}`}
          d={d}
          fill="none"
          stroke="var(--color-hairline)"
          strokeWidth={0.5}
          strokeDasharray="4 4"
        />
      ))}

      {/* 轴线 */}
      {axes.map((a, i) => (
        <line
          key={`axis-${i}`}
          x1={a.x1}
          y1={a.y1}
          x2={a.x2}
          y2={a.y2}
          stroke="var(--color-hairline)"
          strokeWidth={0.5}
        />
      ))}

      {/* 数据多边形 */}
      <path
        d={polygonD}
        fill="var(--color-primary)"
        fillOpacity={0.15}
        stroke="var(--color-primary)"
        strokeWidth={2}
        style={{ transition: 'd 0.4s ease' }}
      />

      {/* 数据点圆点 */}
      {dots.map((dot, i) => (
        <circle
          key={`dot-${i}`}
          cx={dot.x}
          cy={dot.y}
          r={4}
          fill={dot.color ?? 'var(--color-primary)'}
          style={{ transition: 'cx 0.4s ease, cy 0.4s ease' }}
        />
      ))}

      {/* 维度标签 */}
      {labels.map((lb, i) => (
        <text
          key={`label-${i}`}
          x={lb.x}
          y={lb.y}
          textAnchor={lb.anchor}
          dominantBaseline="central"
          fontSize={11}
          fill="var(--color-ink)"
        >
          {lb.text}
        </text>
      ))}

      {/* 分数标签 */}
      {dots.map((dot, i) => {
        const off = scoreOffset(i);
        return (
          <text
            key={`score-${i}`}
            x={dot.x + off.dx}
            y={dot.y + off.dy}
            textAnchor={off.anchor}
            dominantBaseline="central"
            fontSize={10}
            fill="var(--color-steel)"
          >
            {dot.score}
          </text>
        );
      })}
    </svg>
  );
});

/* ============================================================
 * 辅助函数：把错误基因统计 → 六维得分
 * ============================================================ */

/** 维度定义：名称 → 关联的 ErrorGeneCategory[] */
const DIMENSION_MAP: { dimension: string; categories: ErrorGeneCategory[] }[] = [
  { dimension: '理解力', categories: ['concept-forgotten', 'concept-misunderstood'] },
  { dimension: '应用力', categories: ['application-failure'] },
  { dimension: '计算力', categories: ['calculation'] },
  { dimension: '方法力', categories: ['method'] },
  { dimension: '审题力', categories: ['misreading', 'careless'] },
  { dimension: '时间管理', categories: ['time-pressure'] },
];

// eslint-disable-next-line react-refresh/only-export-components
export function calculateRadarData(
  _genes: { category: string; knowledgePoint: string }[],
  totalByCategory: Map<string, number>,
): RadarDataPoint[] {
  // 各维度错误数
  const dimCounts = DIMENSION_MAP.map(({ dimension, categories }) => {
    let count = 0;
    for (const cat of categories) {
      count += totalByCategory.get(cat) ?? 0;
    }
    return { dimension, count };
  });

  // 最大错误数（用于归一化）
  const maxCount = Math.max(...dimCounts.map((d) => d.count), 1);

  return dimCounts.map(({ dimension, count }) => ({
    dimension,
    score: Math.max(0, Math.min(100, Math.round(100 - (count / maxCount) * 100))),
  }));
}
