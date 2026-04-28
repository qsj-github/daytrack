import { create } from 'zustand';
import { db } from '../lib/db';
import { useSettingsStore } from './useSettingsStore';
import { ragChat } from '../services/rag';
import { type RagMessage, type RagSource } from '../types';

interface RagState {
  messages: RagMessage[];
  isStreaming: boolean;
  selectedSources: RagSource[];

  sendMessage: (content: string) => Promise<void>;
  loadHistory: () => Promise<void>;
  clearHistory: () => Promise<void>;
}

export const useRagStore = create<RagState>((set, get) => ({
  messages: [],
  isStreaming: false,
  selectedSources: [],

  sendMessage: async (content) => {
    const settings = useSettingsStore.getState().settings;
    if (!settings?.aiApiKey) return;

    const userMsg: RagMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      sources: [],
      createdAt: Date.now(),
    };

    set((state) => ({
      messages: [...state.messages, userMsg],
      isStreaming: true,
    }));

    try {
      const { content: reply, sources } = await ragChat(
        [...get().messages],
        settings
      );

      const assistantMsg: RagMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: reply,
        sources,
        createdAt: Date.now(),
      };

      set((state) => ({
        messages: [...state.messages, assistantMsg],
        selectedSources: sources,
        isStreaming: false,
      }));

      await db.ragMessages.bulkAdd([userMsg, assistantMsg]);
    } catch (err) {
      console.error('RAG Chat 失败:', err);
      set({ isStreaming: false });
    }
  },

  loadHistory: async () => {
    const messages = await db.ragMessages
      .orderBy('createdAt')
      .toArray();
    set({ messages });
  },

  clearHistory: async () => {
    await db.ragMessages.clear();
    set({ messages: [], selectedSources: [] });
  },
}));
