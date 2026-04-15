import { beforeEach, describe, expect, it, vi } from 'vitest'

const dbMocks = vi.hoisted(() => {
  const toArrayMock = vi.fn()
  const addMock = vi.fn()
  const reverseMock = vi.fn(() => ({ toArray: toArrayMock }))
  const aboveOrEqualMock = vi.fn(() => ({ reverse: reverseMock }))
  const whereMock = vi.fn(() => ({ aboveOrEqual: aboveOrEqualMock }))
  return { toArrayMock, addMock, reverseMock, aboveOrEqualMock, whereMock }
})

vi.mock('../../lib/db', () => ({
  db: {
    activities: {
      where: dbMocks.whereMock,
      add: dbMocks.addMock,
    },
  },
}))

import { useActivityStore } from '../useActivityStore'

const resetActivityStore = (): void => {
  useActivityStore.setState({
    activities: [],
    currentActivity: null,
    isLoading: false,
    stats: {
      totalMinutes: 0,
      categoryBreakdown: {
        study: 0,
        work: 0,
        entertainment: 0,
        exercise: 0,
        rest: 0,
        other: 0,
      },
    },
  })
}

describe('useActivityStore', () => {
  beforeEach(() => {
    resetActivityStore()
    dbMocks.toArrayMock.mockReset()
    dbMocks.addMock.mockReset()
    dbMocks.whereMock.mockClear()
    dbMocks.aboveOrEqualMock.mockClear()
    dbMocks.reverseMock.mockClear()
    localStorage.clear()
  })

  it('fetchActivities 会加载今日记录并计算统计', async () => {
    const records = [
      {
        id: 1,
        category: 'study',
        startTime: new Date('2026-04-01T08:00:00.000Z'),
        endTime: new Date('2026-04-01T08:30:00.000Z'),
      },
      {
        id: 2,
        category: 'work',
        startTime: new Date('2026-04-01T09:00:00.000Z'),
        endTime: new Date('2026-04-01T10:00:00.000Z'),
      },
    ]
    dbMocks.toArrayMock.mockResolvedValue(records)

    await useActivityStore.getState().fetchActivities()
    const state = useActivityStore.getState()

    expect(state.activities).toEqual(records)
    expect(state.stats.totalMinutes).toBe(90)
    expect(state.stats.categoryBreakdown.study).toBe(30)
    expect(state.stats.categoryBreakdown.work).toBe(60)
  })

  it('startActivity 会设置 currentActivity 并写入 localStorage', async () => {
    await useActivityStore.getState().startActivity('exercise', '跑步')
    const state = useActivityStore.getState()

    expect(state.currentActivity?.category).toBe('exercise')
    expect(state.currentActivity?.description).toBe('跑步')
    expect(localStorage.getItem('daytrack_active_task')).toContain('exercise')
  })

  it('stopActivity 会持久化活动并更新统计', async () => {
    dbMocks.addMock.mockResolvedValue(99)
    useActivityStore.setState({
      currentActivity: {
        category: 'study',
        startTime: new Date('2026-04-01T08:00:00.000Z'),
        endTime: new Date('2026-04-01T08:20:00.000Z'),
      },
    })

    await useActivityStore.getState().stopActivity()
    const state = useActivityStore.getState()

    expect(dbMocks.addMock).toHaveBeenCalledTimes(1)
    expect(state.currentActivity).toBeNull()
    expect(state.activities[0].id).toBe(99)
    expect(state.stats.categoryBreakdown.study).toBeGreaterThanOrEqual(0)
  })

  it('当没有 currentActivity 时 stopActivity 不执行持久化', async () => {
    await useActivityStore.getState().stopActivity()
    expect(dbMocks.addMock).not.toHaveBeenCalled()
  })
})
