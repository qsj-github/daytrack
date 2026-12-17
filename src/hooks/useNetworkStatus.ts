/**
 * 网络状态检测 Hook
 * 监听 online/offline 事件，返回当前网络状态
 * 恢复网络时自动触发 AI 离线队列消费
 */
import { useState, useEffect } from 'react';
import type { PracticeQuestion } from '@/types';
import { processQueue, getQueueStats } from '@/services/aiOfflineQueue';
import { flushPendingSync } from '@/services/sync/practiceSync';
import { pullPracticeRecords } from '@/services/sync/practicePull';
import { flushPendingEntities, pullEntities } from '@/services/sync/entitySync';
import { syncMockExamResultsInBackground } from '@/services/mockExamResultService';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useAuthStore } from '@/store/useAuthStore';
// 该 store 已被 PracticePage/MockExamPage 等静态页面钉在主包，
// 动态 import 无分包效果（INEFFECTIVE_DYNAMIC_IMPORT），静态导入即可
import { useWrongNoteStore } from '@/store/useWrongNoteStore';

export interface NetworkStatus {
  isOnline: boolean;
  wasOffline: boolean;
  queueStats: { pending: number; processing: number; failed: number };
}

/** 当前会话账号（队列消费按此过滤条目归属） */
function currentUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

/** 队列消费处理器（按请求类型分发）。导出仅供测试 */
export async function defaultQueueHandler(type: string, payload: Record<string, unknown>): Promise<unknown> {
  // 错因诊断重试:记录已删除则视为完成,否则重跑诊断(内部按 recordId 幂等)
  if (type === 'errorGeneDiagnosis') {
    const recordId = payload.recordId as string;
    const { db } = await import('@/lib/db');
    const record = await db.practiceRecords.get(recordId);
    if (!record) return null;
    // 记录归属兜底校验：修复前入库的遗留条目无 userId 戳，队列级过滤拦不住。
    // 他人记录不得代跑——跨账号回写错因会污染双方数据；丢弃后仍可在
    // 错题本管理页手动重试补诊断
    if (record.userId !== currentUserId()) {
      console.warn('[queue] 跳过他人账号的诊断条目:', recordId, 'record.userId =', record.userId);
      return null;
    }
    const ok = await useWrongNoteStore.getState().processWrongAnswer(record);
    if (!ok) throw new Error('error gene diagnosis failed, will retry');
    return ok;
  }
  // 历史遗留类型:无入队方,标记完成避免占用重试次数
  if (type === 'analysis') {
    return null;
  }

  const { getExplanation } = await import('@/services/aiExplanationService');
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
        // L0 降本：题库自带解析优先，缺失才调 LLM
        explanation: question.explanation,
      });
    }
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

      // 恢复网络后自动消费队列 + 冲刷同步 outbox（练习记录 + 可变学习实体）
      processQueue(defaultQueueHandler, { userId: currentUserId() })
        .then(() => {
          setQueueStats(getQueueStats());
        })
        .catch(() => undefined); // 队列消费异常不冒泡成 unhandled rejection
      void flushPendingSync();
      void flushPendingEntities();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setWasOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // 启动即冲刷一次同步 outbox + 消费 AI 重试队列，之后每 60s 一次
    // （同步幂等且受服务端限流约束分批；队列消费内部有并发守卫与重试上限）
    void flushPendingSync();
    // 启动时下行拉取云端历史记录（24h 节流，静默容错；仅启动一次，online/定时器不挂）
    void pullPracticeRecords();
    // 启动时下行拉取可变学习实体（补弱计划/笔记/标记，1h 节流，同样仅启动一次）
    void pullEntities();
    // 启动时后台同步模考整卷成绩（独立 24h 节流，同样仅启动一次）
    void syncMockExamResultsInBackground();
    processQueue(defaultQueueHandler, { userId: currentUserId() })
      .then(() => setQueueStats(getQueueStats()))
      .catch(() => undefined);
    const syncIntervalId = window.setInterval(() => {
      void flushPendingSync();
      void flushPendingEntities();
      processQueue(defaultQueueHandler, { userId: currentUserId() })
        .then(() => setQueueStats(getQueueStats()))
        .catch(() => undefined);
    }, 60_000);

    // 初始检查队列
    setQueueStats(getQueueStats());

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(syncIntervalId);
    };
  }, []);

  return { isOnline, wasOffline, queueStats };
}
