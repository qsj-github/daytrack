import { create } from 'zustand'
import { PomodoroStatus, PomodoroSettings } from '../types'
import { useTaskStore } from './useTaskStore'

interface PomodoroState {
  status: PomodoroStatus;
  timeLeft: number; // 秒
  sessionsCompleted: number;
  settings: PomodoroSettings;
  currentTaskId: string | null;
  
  // Actions
  startFocus: () => void;
  startShortBreak: () => void;
  startLongBreak: () => void;
  resetTimer: () => void;
  tick: () => void;
  setSettings: (settings: Partial<PomodoroSettings>) => void;
  setCurrentTask: (taskId: string | null) => void;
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
  currentTaskId: null,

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

  setCurrentTask: (taskId) => set({ currentTaskId: taskId }),

  tick: () => set((state) => {
    if (state.timeLeft <= 1) {
      const isFocusFinished = state.status === 'focus';
      
      if (isFocusFinished && state.currentTaskId) {
        const taskStore = useTaskStore.getState();
        const focusDuration = state.settings.focusTime * 60;
        taskStore.addFocusTime(state.currentTaskId, focusDuration).catch(console.error);
      }

      return { 
        timeLeft: 0,
        sessionsCompleted: isFocusFinished ? state.sessionsCompleted + 1 : state.sessionsCompleted,
        currentTaskId: isFocusFinished ? null : state.currentTaskId,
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
