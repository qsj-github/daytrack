import { create } from 'zustand';
import { db } from '../lib/db';
import { type AIProvider, type CustomApiFormat, type AppSettings } from '../types';
import { useAuthStore } from './useAuthStore';
import { getBaseUrl, isAnthropicFormat } from '../services/ai';
import toast from 'react-hot-toast';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

export interface TestConnectionOverrides {
  aiProvider?: AIProvider;
  aiApiKey?: string;
  aiCustomBaseUrl?: string;
  aiCustomFormat?: CustomApiFormat;
  aiModel?: string;
  corsProxyUrl?: string;
}

interface SettingsState {
  settings: AppSettings | null;
  isLoading: boolean;

  fetchSettings: () => Promise<void>;
  updateSettings: (updates: Partial<AppSettings>) => Promise<void>;
  testAIConnection: (overrides?: TestConnectionOverrides) => Promise<boolean>;
  fetchAvailableModels: (overrides?: TestConnectionOverrides) => Promise<string[]>;
}

function getDefaultSettings(): AppSettings {
  return {
    id: getUserId(),
    aiProvider: 'claude',
    aiApiKey: '',
    aiCustomBaseUrl: '',
    aiCustomFormat: 'openai',
    aiModel: '',
    corsProxyUrl: '',
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  isLoading: false,

  fetchSettings: async () => {
    try {
      const userId = getUserId();
      const settings = await db.settings.get(userId);
      if (settings) {
        set({ settings });
      } else {
        const defaults = getDefaultSettings();
        await db.settings.add(defaults);
        set({ settings: defaults });
      }
    } catch (err) {
      toast.error('加载设置失败');
    }
  },

  updateSettings: async (updates) => {
    try {
      await db.settings.update(getUserId(), updates);
      await get().fetchSettings();
      toast.success('设置已保存');
    } catch (err) {
      toast.error('保存设置失败');
    }
  },

  testAIConnection: async (overrides?: TestConnectionOverrides) => {
    const saved = get().settings;
    if (!saved) { toast.error('请先保存 AI 配置'); return false; }
    const merged: AppSettings = {
      ...saved,
      aiProvider: overrides?.aiProvider ?? saved.aiProvider,
      aiApiKey: overrides?.aiApiKey ?? saved.aiApiKey,
      aiCustomBaseUrl: overrides?.aiCustomBaseUrl ?? saved.aiCustomBaseUrl,
      aiCustomFormat: overrides?.aiCustomFormat ?? saved.aiCustomFormat,
      aiModel: overrides?.aiModel ?? saved.aiModel,
      corsProxyUrl: overrides?.corsProxyUrl ?? saved.corsProxyUrl,
    };

    if (!merged.aiApiKey) {
      toast.error('请先配置 API Key');
      return false;
    }

    if (merged.aiProvider === 'custom' && !merged.aiCustomBaseUrl) {
      toast.error('自定义提供商需要填写 API Base URL');
      return false;
    }

    try {
      const baseUrl = getBaseUrl(merged);
      const anthropic = isAnthropicFormat(merged);
      const endpoint = anthropic ? '/messages' : '/chat/completions';
      const rawUrl = `${baseUrl}${endpoint}`;
      const url = merged.corsProxyUrl
        ? `${merged.corsProxyUrl}${encodeURIComponent(rawUrl)}`
        : rawUrl;

      const headers: Record<string, string> = anthropic
        ? {
            'Content-Type': 'application/json',
            'x-api-key': merged.aiApiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          }
        : {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${merged.aiApiKey}`,
          };

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: merged.aiModel || (anthropic ? 'claude-sonnet-4-20250514' : 'gpt-4o'),
          max_tokens: 10,
          messages: [{ role: 'user', content: 'Hi' }],
        }),
      });

      let data: Record<string, unknown> | null = null;
      try {
        data = await response.json();
      } catch {
        toast.error(`AI 连接失败: 非 JSON 响应 (HTTP ${response.status})`);
        return false;
      }

      // ── 检测 1：OpenAI 格式业务错误 ──
      if (data?.error) {
        const err = data.error;
        const msg = typeof err === 'string'
          ? err
          : ((err as Record<string, unknown>)?.message as string) || JSON.stringify(err);
        toast.error(`AI 连接失败: ${msg}`);
        return false;
      }

      // ── 检测 2：Claude 格式业务错误 ──
      if (data?.type === 'error') {
        const err = data.error as Record<string, unknown> | undefined;
        const msg = (err?.message as string) || 'API 错误';
        toast.error(`AI 连接失败: ${msg}`);
        return false;
      }

      // ── 检测 3：HTTP 层错误 ──
      if (!response.ok) {
        const errorText = JSON.stringify(data).slice(0, 200);
        toast.error(`AI 连接失败 (${response.status}): ${errorText}`);
        return false;
      }

      // ── 检测 4：宽松验证响应内容 ──
      // 不同网关/代理的响应格式不尽相同，测试连接只验证有内容返回即可
      const hasContent = anthropic
        ? !!((data as Record<string, unknown>)?.content)
        : !!((data as Record<string, unknown>)?.choices);
      if (!hasContent) {
        // 无法识别响应结构，但仍然 HTTP 200 + 无 error，大概率是能用的
      }

      toast.success('AI 连接成功');
      return true;

    } catch (err) {
      const message = err instanceof TypeError
        ? '网络请求失败，请检查网络连接或 CORS 代理配置'
        : 'AI 连接失败，请检查配置';
      toast.error(message);
      return false;
    }
  },

  fetchAvailableModels: async (overrides?: TestConnectionOverrides) => {
    const saved = get().settings;
    if (!saved) { toast.error('请先保存 AI 配置'); return []; }
    const merged: AppSettings = {
      ...saved,
      aiProvider: overrides?.aiProvider ?? saved.aiProvider,
      aiApiKey: overrides?.aiApiKey ?? saved.aiApiKey,
      aiCustomBaseUrl: overrides?.aiCustomBaseUrl ?? saved.aiCustomBaseUrl,
      aiCustomFormat: overrides?.aiCustomFormat ?? saved.aiCustomFormat,
      corsProxyUrl: overrides?.corsProxyUrl ?? saved.corsProxyUrl,
    };

    if (!merged.aiApiKey) {
      toast.error('请先配置 API Key');
      return [];
    }

    if (merged.aiProvider === 'custom' && !merged.aiCustomBaseUrl) {
      toast.error('自定义提供商需要填写 API Base URL');
      return [];
    }

    const anthropic = isAnthropicFormat(merged);

    try {
      const baseUrl = getBaseUrl(merged);
      const rawUrl = `${baseUrl}/models`;
      const url = merged.corsProxyUrl
        ? `${merged.corsProxyUrl}${encodeURIComponent(rawUrl)}`
        : rawUrl;

      const response = await fetch(url, {
        headers: anthropic
          ? {
              'x-api-key': merged.aiApiKey,
              'anthropic-version': '2023-06-01',
            }
          : {
              'Authorization': `Bearer ${merged.aiApiKey}`,
            },
      });

      if (!response.ok) {
        if (anthropic) {
          return [];
        }
        toast.error('拉取模型列表失败，该 API 可能不支持');
        return [];
      }

      const data = await response.json();
      const models: string[] = (data.data || [])
        .map((m: { id: string }) => m.id)
        .sort();
      return models;
    } catch {
      if (anthropic) {
        return [];
      }
      toast.error('网络请求失败，请检查网络连接或 CORS 代理配置');
      return [];
    }
  },
}));
