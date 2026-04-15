import { ActivityRecord, CategoryType } from '../types'

export interface ActivityStats {
  totalMinutes: number
  categoryBreakdown: Record<CategoryType, number>
}

export const EMPTY_CATEGORY_BREAKDOWN: Record<CategoryType, number> = {
  study: 0,
  work: 0,
  entertainment: 0,
  exercise: 0,
  rest: 0,
  other: 0,
}

export const createEmptyStats = (): ActivityStats => ({
  totalMinutes: 0,
  categoryBreakdown: { ...EMPTY_CATEGORY_BREAKDOWN },
})

// 统计原则：
// 1) 只统计“已结束”的记录（endTime 存在）
// 2) 时长按分钟向下取整，保证前端展示和累计口径一致
// 3) 任何异常时间差（负数）都按 0 处理，避免污染总计
export const calculateStats = (records: ActivityRecord[]): ActivityStats => {
  const stats = createEmptyStats()

  for (const record of records) {
    if (!record.endTime) {
      continue
    }

    const duration = Math.max(
      0,
      Math.floor(
        (new Date(record.endTime).getTime() - new Date(record.startTime).getTime()) / 60000
      )
    )

    stats.totalMinutes += duration
    stats.categoryBreakdown[record.category] += duration
  }

  return stats
}
