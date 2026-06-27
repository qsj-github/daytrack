/**
 * 网络状态检测 Hook
 * 监听 online/offline 事件，返回当前网络状态
 * 恢复网络时自动触发 AI 离线队列消费
 */
import { useState, useEffect } from 'react';
import type { PracticeQuestion } from '@/types';
import type { QuestionGenConfig } from '@/services/aiQuestionGenService';
import { processQueue, getQueueStats } from '@/services/aiOfflineQueue';
import { useSettingsStore } from '@/store/useSettingsStore';

export interface NetworkStatus {
  isOnline: boolean;
  wasOffline: boolean;
  queueStats: { pending: number; processing: number; failed: number };
}

/** 队列消费处理器（按请求类型分发） */
async function defaultQueueHandler(type: string, payload: Record<string, unknown>): Promise<unknown> {
  const { getExplanation } = await import('@/services/aiExplanationService');
  const { generateQuestions } = await import('@/services/aiQuestionGenService');
  const { settings } = useSettingsStore.getState();
  if (!settings) throw new Error('AI settings not configured');

  switch (type) {
    case 'explanation': {
      const question = payload.question as PracticeQuestion;
      return getExplanation({
        questionId: question.id,
        text: question.question,
        options: question.options,
        answer: question.answer,
        subject: question.subject,
        chapter: question.chapter,
      });
    }
    case 'question-gen':
      return generateQuestions(payload.config as QuestionGenConfig, settings);
    default:
      throw new Error(`Unknown queue type: ${type}`);
  }
}

export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);
  const [queueStats, setQueueStats] = useState(getQueueStats());

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setWasOffline(true);

      // 恢复网络后自动消费队列
      processQueue(defaultQueueHandler).then(() => {
        setQueueStats(getQueueStats());
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
      setWasOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // 初始检查队列
    setQueueStats(getQueueStats());

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return { isOnline, wasOffline, queueStats };
}
