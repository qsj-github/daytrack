import { beforeEach, describe, expect, it } from 'vitest'
import { useThemeStore } from '../useThemeStore'

describe('useThemeStore', () => {
  beforeEach(() => {
    // 每次测试前清空 class 和 store 状态
    document.documentElement.classList.remove('dark')
    useThemeStore.setState({ isDark: false })
    localStorage.clear()
  })

  it('初始状态为浅色模式', () => {
    expect(useThemeStore.getState().isDark).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('toggle 会切换 isDark 状态并同步 DOM class', () => {
    useThemeStore.getState().toggle()
    expect(useThemeStore.getState().isDark).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    useThemeStore.getState().toggle()
    expect(useThemeStore.getState().isDark).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
