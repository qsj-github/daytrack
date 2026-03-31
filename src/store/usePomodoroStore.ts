import { create } from 'zustand'
import { PomodoroStatus, PomodoroSettings } from '../types'

interface PomodoroState {
  status: PomodoroStatus;
  timeLeft: number; // 秒
  sessionsCompleted: number;
  settings: PomodoroSettings;
  
  // Actions
  startFocus: () => void;
  startShortBreak: () => void;
  startLongBreak: () => void;
  resetTimer: () => void;
  tick: () => void;
  setSettings: (settings: Partial<PomodoroSettings>) => void;
}

const DEFAULT_SETTINGS: PomodoroSettings = {
  focusTime: 25,
  shortBreakTime: 5,
  longBreakTime: 15,
  sessionsUntilLongBreak: 4,
};

export const usePomodoroStore = create<PomodoroState>((set, get) => ({
  status: 'idle',
  timeLeft: DEFAULT_SETTINGS.focusTime * 60,
  sessionsCompleted: 0,
  settings: DEFAULT_SETTINGS,

  startFocus: () => set({ 
    status: 'focus', 
    timeLeft: get().settings.focusTime * 60 
  }),

  startShortBreak: () => set({ 
    status: 'shortBreak', 
    timeLeft: get().settings.shortBreakTime * 60 
  }),

  startLongBreak: () => set({ 
    status: 'longBreak', 
    timeLeft: get().settings.longBreakTime * 60 
  }),

  resetTimer: () => set({ 
    status: 'idle', 
    timeLeft: get().settings.focusTime * 60 
  }),

  tick: () => set((state) => {
    if (state.timeLeft <= 0) {
      // 只有在专注模式结束时才增加计数
      const isFocusFinished = state.status === 'focus';
      return { 
        timeLeft: 0,
        sessionsCompleted: isFocusFinished ? state.sessionsCompleted + 1 : state.sessionsCompleted
      };
    }
    return { timeLeft: state.timeLeft - 1 };
  }),

  setSettings: (newSettings) => set((state) => ({
    settings: { ...state.settings, ...newSettings },
    // 如果处于 idle，更新初始时间
    timeLeft: state.status === 'idle' 
      ? (newSettings.focusTime || state.settings.focusTime) * 60 
      : state.timeLeft
  })),
}))
