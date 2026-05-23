import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { PracticeRecord } from '@/types';

interface Props {
  records: PracticeRecord[];
}

const COLORS = {
  easy: '#22c55e',
  medium: '#eab308',
  hard: '#ef4444',
};

const LABELS = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
};

export function DifficultyPieChart({ records }: Props) {
  const difficultyMap = { easy: 0, medium: 0, hard: 0 };
  records.forEach(r => {
    const d = (r as unknown as Record<string, unknown>).difficulty as keyof typeof difficultyMap;
    if (d && d in difficultyMap) difficultyMap[d]++;
  });

  const data = Object.entries(difficultyMap)
    .filter(([, v]) => v > 0)
    .map(([key, value]) => ({
      name: LABELS[key as keyof typeof LABELS],
      value,
      color: COLORS[key as keyof typeof COLORS],
    }));

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-56" style={{ color: 'var(--color-steel)' }}>
        暂无数据
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={50}
          outerRadius={80}
          paddingAngle={2}
          dataKey="value"
        >
          {data.map((entry, i) => (
            <Cell key={i} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '8px',
            fontSize: '13px',
          }}
        />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
