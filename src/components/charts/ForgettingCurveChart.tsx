/**
 * ForgettingCurveChart — 艾宾浩斯遗忘曲线可视化
 *
 * 纯 SVG 实现，无外部依赖。
 * 展示记忆保留率随时间衰减的趋势。
 */

import { useMemo } from 'react';

interface ForgettingCurveChartProps {
  /** 稳定性参数 S（越大衰减越慢） */
  stability?: number;
  /** 显示天数 */
  days?: number;
  /** 宽度 */
  width?: number;
  /** 高度 */
  height?: number;
  /** 当前已过天数（标记点） */
  currentDay?: number;
}

function calcRetention(day: number, stability: number): number {
  if (day <= 0 || stability <= 0) return 1;
  return Math.exp(-day / stability);
}

export default function ForgettingCurveChart({
  stability = 3,
  days = 14,
  width = 260,
  height = 140,
  currentDay,
}: ForgettingCurveChartProps) {
  const padding = { top: 12, right: 12, bottom: 24, left: 32 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const points = useMemo(() => {
    return Array.from({ length: days + 1 }, (_, i) => ({
      day: i,
      retention: calcRetention(i, stability),
    }));
  }, [stability, days]);

  const toX = (day: number) => padding.left + (day / days) * chartW;
  const toY = (retention: number) => padding.top + (1 - retention) * chartH;

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.day).toFixed(1)},${toY(p.retention).toFixed(1)}`)
    .join(' ');

  const areaD = `${pathD} L${toX(days).toFixed(1)},${toY(0).toFixed(1)} L${toX(0).toFixed(1)},${toY(0).toFixed(1)} Z`;

  const currentRetention = currentDay != null ? calcRetention(currentDay, stability) : null;

  return (
    <svg width={width} height={height} role="img" aria-label="遗忘曲线图">
      {/* 网格线 */}
      {[0, 0.25, 0.5, 0.75, 1].map((r) => (
        <line
          key={r}
          x1={padding.left}
          y1={toY(r)}
          x2={padding.left + chartW}
          y2={toY(r)}
          stroke="#E5E7EB"
          strokeWidth={0.5}
          strokeDasharray={r === 0.6 ? '4,2' : undefined}
        />
      ))}

      {/* 面积填充 */}
      <path d={areaD} fill="url(#curveGradient)" opacity={0.3} />

      {/* 曲线 */}
      <path d={pathD} fill="none" stroke="#1890FF" strokeWidth={2} strokeLinecap="round" />

      {/* 60% 参考线标签 */}
      <text x={padding.left + chartW + 2} y={toY(0.6) + 3} fontSize={9} fill="#999">
        60%
      </text>

      {/* 当前位置标记 */}
      {currentRetention != null && currentDay != null && currentDay <= days && (
        <>
          <circle cx={toX(currentDay)} cy={toY(currentRetention)} r={4} fill="#FF4D4F" stroke="#FFF" strokeWidth={1.5} />
          <text x={toX(currentDay)} y={toY(currentRetention) - 8} fontSize={9} fill="#FF4D4F" textAnchor="middle" fontWeight={600}>
            {(currentRetention * 100).toFixed(0)}%
          </text>
        </>
      )}

      {/* X 轴刻度 */}
      {[0, Math.round(days / 4), Math.round(days / 2), Math.round((3 * days) / 4), days].map((d) => (
        <text key={d} x={toX(d)} y={height - 4} fontSize={9} fill="#999" textAnchor="middle">
          {d}天
        </text>
      ))}

      {/* Y 轴刻度 */}
      {[0, 0.5, 1].map((r) => (
        <text key={r} x={padding.left - 4} y={toY(r) + 3} fontSize={9} fill="#999" textAnchor="end">
          {(r * 100).toFixed(0)}
        </text>
      ))}

      {/* 渐变定义 */}
      <defs>
        <linearGradient id="curveGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1890FF" stopOpacity={0.4} />
          <stop offset="100%" stopColor="#1890FF" stopOpacity={0.05} />
        </linearGradient>
      </defs>
    </svg>
  );
}
