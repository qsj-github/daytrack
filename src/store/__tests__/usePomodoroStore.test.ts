import { beforeEach, describe, expect, it } from 'vitest'
import { usePomodoroStore } from '../usePomodoroStore'

const resetPomodoroStore = (): void => {
  usePomodoroStore.setState({
    status: 'idle',
    timeLeft: 25 * 60,
    sessionsCompleted: 0,
    settings: {
      focusTime: 25,
      shortBreakTime: 5,
      longBreakTime: 15,
      sessionsUntilLongBreak: 4,
    },
  })
}

describe('usePomodoroStore', () => {
  beforeEach(() => {
    resetPomodoroStore()
  })

  it('初始状态正确', () => {
    const state = usePomodoroStore.getState()
    expect(state.status).toBe('idle')
    expect(state.timeLeft).toBe(1500)
    expect(state.sessionsCompleted).toBe(0)
  })

  it('startFocus 会进入专注状态并重置时长', () => {
    usePomodoroStore.getState().setSettings({ focusTime: 30 })
    usePomodoroStore.getState().startFocus()
    const state = usePomodoroStore.getState()
    expect(state.status).toBe('focus')
    expect(state.timeLeft).toBe(1800)
  })

  it('tick 每次减少 1 秒', () => {
    usePomodoroStore.setState({ status: 'focus', timeLeft: 3 })
    usePomodoroStore.getState().tick()
    expect(usePomodoroStore.getState().timeLeft).toBe(2)
  })

  it('timeLeft 到 0 后不会继续减少', () => {
    usePomodoroStore.setState({ status: 'shortBreak', timeLeft: 0 })
    usePomodoroStore.getState().tick()
    expect(usePomodoroStore.getState().timeLeft).toBe(0)
  })

  it('专注结束时会累加 sessionsCompleted', () => {
    usePomodoroStore.setState({ status: 'focus', timeLeft: 0, sessionsCompleted: 2 })
    usePomodoroStore.getState().tick()
    expect(usePomodoroStore.getState().sessionsCompleted).toBe(3)
  })

  it('setSettings 在 idle 下会同步刷新 timeLeft', () => {
    usePomodoroStore.getState().setSettings({ focusTime: 40 })
    const state = usePomodoroStore.getState()
    expect(state.settings.focusTime).toBe(40)
    expect(state.timeLeft).toBe(2400)
  })

  it('resetTimer 会回到 idle 并按当前 focusTime 重置', () => {
    usePomodoroStore.getState().setSettings({ focusTime: 50 })
    usePomodoroStore.setState({ status: 'focus', timeLeft: 10 })
    usePomodoroStore.getState().resetTimer()
    const state = usePomodoroStore.getState()
    expect(state.status).toBe('idle')
    expect(state.timeLeft).toBe(3000)
  })
})
