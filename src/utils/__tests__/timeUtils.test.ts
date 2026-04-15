import { describe, expect, it } from 'vitest'
import { formatClockTime, formatElapsedTime, splitTotalMinutes } from '../timeUtils'

describe('timeUtils', () => {
  describe('formatClockTime', () => {
    it('把秒数格式化为 mm:ss', () => {
      expect(formatClockTime(0)).toBe('00:00')
      expect(formatClockTime(5)).toBe('00:05')
      expect(formatClockTime(65)).toBe('01:05')
    })

    it('会自动处理负数和小数', () => {
      expect(formatClockTime(-12)).toBe('00:00')
      expect(formatClockTime(10.9)).toBe('00:10')
    })
  })

  describe('formatElapsedTime', () => {
    it('显示运行时长，必要时展示小时位', () => {
      expect(formatElapsedTime(59)).toBe('00:59')
      expect(formatElapsedTime(65)).toBe('01:05')
      expect(formatElapsedTime(3661)).toBe('01:01:01')
    })
  })

  describe('splitTotalMinutes', () => {
    it('把总分钟拆分成小时和剩余分钟', () => {
      expect(splitTotalMinutes(0)).toEqual({ hours: 0, minutes: 0 })
      expect(splitTotalMinutes(61)).toEqual({ hours: 1, minutes: 1 })
      expect(splitTotalMinutes(135)).toEqual({ hours: 2, minutes: 15 })
    })

    it('处理非法输入时保持安全边界', () => {
      expect(splitTotalMinutes(-1)).toEqual({ hours: 0, minutes: 0 })
      expect(splitTotalMinutes(1.8)).toEqual({ hours: 0, minutes: 1 })
    })
  })
})
