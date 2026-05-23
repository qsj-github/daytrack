import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export function YearTrendLineChart() {
  return (
    <div className="flex flex-col items-center justify-center h-56" style={{ color: 'var(--color-steel)' }}>
      <p className="text-body-sm">暂无真题年份数据</p>
      <p className="text-caption mt-1">导入真题试卷后将显示年份趋势分析</p>
    </div>
  );
}
