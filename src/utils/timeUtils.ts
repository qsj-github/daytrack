export interface TotalTimeParts {
  hours: number
  minutes: number
}

// 给番茄钟使用：把秒数固定显示为 mm:ss，比如 65 秒 => 01:05
export const formatClockTime = (seconds: number): string => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safeSeconds / 60)
  const secs = safeSeconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

// 给“正在进行任务”使用：把秒数显示为 hh:mm:ss，但会去掉最左侧多余的 00
// 例如：59 秒 => 00:59，3661 秒 => 01:01:01
export const formatElapsedTime = (seconds: number): string => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(safeSeconds / 3600)
  const mins = Math.floor((safeSeconds % 3600) / 60)
  const secs = safeSeconds % 60
  return [hrs, mins, secs]
    .map((value) => (value < 10 ? `0${value}` : `${value}`))
    .filter((value, index) => value !== '00' || index > 0)
    .join(':')
}

// 给统计卡片使用：把总分钟拆成小时 + 分钟，方便自由拼接展示文案
export const splitTotalMinutes = (totalMinutes: number): TotalTimeParts => {
  const safeMinutes = Math.max(0, Math.floor(totalMinutes))
  return {
    hours: Math.floor(safeMinutes / 60),
    minutes: safeMinutes % 60,
  }
}

/** 距考试日期（YYYY-MM-DD）的剩余天数，已过期返回负数 */
export function examDaysLeft(dateStr: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(`${dateStr}T00:00:00`)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}
