import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PracticeModePreference, ExplanationDisplay } from '../types';

interface UserPreferenceState {
  mode: PracticeModePreference;
  explanationDisplay: ExplanationDisplay;
  setMode: (mode: PracticeModePreference) => void;
  setExplanationDisplay: (display: ExplanationDisplay) => void;
}

const DEFAULT_PREFERENCES: Pick<UserPreferenceState, 'mode' | 'explanationDisplay'> = {
  mode: 'exam',
  explanationDisplay: 'after-submit',
};

export const useUserPreferenceStore = create<UserPreferenceState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFERENCES,
      setMode: (mode) => set({ mode }),
      setExplanationDisplay: (explanationDisplay) => set({ explanationDisplay }),
    }),
    {
      name: 'daytrack-preferences',
    }
  )
);
