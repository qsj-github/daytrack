import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import type { PracticeRecord } from '@/types';

interface Props {
  records: PracticeRecord[];
  subject: string;
}

function getHeatColor(rate: number): string {
  if (rate >= 80) return '#22c55e';
  if (rate >= 60) return '#eab308';
  if (rate >= 40) return '#f97316';
  return '#ef4444';
}

export function ChapterHeatBar({ records, subject }: Props) {
  const chapterMap = new Map<string, { total: number; correct: number }>();
  records
    .filter(r => r.subject === subject && r.chapter)
    .forEach(r => {
      const ch = r.chapter;
      if (!ch) return;
      const prev = chapterMap.get(ch) || { total: 0, correct: 0 };
      prev.total++;
      if (r.isCorrect) prev.correct++;
      chapterMap.set(ch, prev);
    });

  const data = Array.from(chapterMap.entries())
    .map(([chapter, stat]) => ({
      name: chapter.length > 12 ? chapter.slice(0, 12) + '...' : chapter,
      正确率: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
      count: stat.total,
    }))
    .sort((a, b) => b.正确率 - a.正确率)
    .slice(0, 10);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-56" style={{ color: 'var(--color-steel)' }}>
        暂无数据
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, data.length * 36)}>
      <BarChart data={data} layout="vertical" barSize={20}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" horizontal={false} />
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={100} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '8px',
            fontSize: '13px',
          }}
          formatter={(value: number, _: string, props: { payload?: { count?: number } }) => [`${value}% (${props.payload?.count ?? 0}题)`, '正确率']}
        />
        <Bar dataKey="正确率" radius={[0, 4, 4, 0]}>
          {data.map((entry, i) => (
            <Cell key={i} fill={getHeatColor(entry.正确率)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
