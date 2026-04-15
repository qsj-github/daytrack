import { describe, expect, it } from 'vitest'
import { calculateStats, createEmptyStats } from '../statsUtils'
import { ActivityRecord } from '../../types'

const base = new Date('2026-04-01T09:00:00.000Z')

const minutesLater = (minutes: number): Date => new Date(base.getTime() + minutes * 60000)

describe('statsUtils', () => {
  it('createEmptyStats 返回全 0 的初始结构', () => {
    expect(createEmptyStats()).toEqual({
      totalMinutes: 0,
      categoryBreakdown: {
        study: 0,
        work: 0,
        entertainment: 0,
        exercise: 0,
        rest: 0,
        other: 0,
      },
    })
  })

  it('calculateStats 能按分类累计分钟', () => {
    const records: ActivityRecord[] = [
      {
        category: 'study',
        startTime: base,
        endTime: minutesLater(30),
      },
      {
        category: 'work',
        startTime: minutesLater(40),
        endTime: minutesLater(100),
      },
      {
        category: 'study',
        startTime: minutesLater(120),
        endTime: minutesLater(150),
      },
    ]

    expect(calculateStats(records)).toEqual({
      totalMinutes: 120,
      categoryBreakdown: {
        study: 60,
        work: 60,
        entertainment: 0,
        exercise: 0,
        rest: 0,
        other: 0,
      },
    })
  })

  it('跳过未结束记录，避免提前进入统计', () => {
    const records: ActivityRecord[] = [
      {
        category: 'study',
        startTime: base,
      },
    ]

    expect(calculateStats(records)).toEqual(createEmptyStats())
  })

  it('遇到负时长时按 0 处理，避免污染统计', () => {
    const records: ActivityRecord[] = [
      {
        category: 'other',
        startTime: minutesLater(20),
        endTime: minutesLater(10),
      },
    ]

    expect(calculateStats(records)).toEqual({
      totalMinutes: 0,
      categoryBreakdown: {
        study: 0,
        work: 0,
        entertainment: 0,
        exercise: 0,
        rest: 0,
        other: 0,
      },
    })
  })
})
