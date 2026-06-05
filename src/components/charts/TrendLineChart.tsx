import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface TrendLineChartProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any[];
  xKey: string;
  yKey: string;
  height?: number;
  color?: string;
}

export function TrendLineChart({ data, xKey, yKey, height = 200, color = 'var(--color-primary)' }: TrendLineChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center" style={{ height, color: 'var(--color-steel)' }}>
        <p className="text-caption">暂无数据</p>
      </div>
    );
  }

  // Format x-axis labels: show only MM-DD
  const formatted = data.map(d => ({
    ...d,
    [xKey]: typeof d[xKey] === 'string' && d[xKey].length >= 10
      ? (d[xKey] as string).slice(5)  // "2026-06-05" → "06-05"
      : d[xKey],
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={formatted} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" />
        <XAxis
          dataKey={xKey}
          tick={{ fontSize: 11, fill: 'var(--color-steel)' }}
          tickLine={false}
          axisLine={{ stroke: 'var(--color-hairline)' }}
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'var(--color-steel)' }}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 8,
            fontSize: 12,
          }}
          labelStyle={{ color: 'var(--color-ink)' }}
        />
        <Line
          type="monotone"
          dataKey={yKey}
          stroke={color}
          strokeWidth={2}
          dot={{ r: 3, fill: color }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
