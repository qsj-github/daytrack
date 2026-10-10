import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { analyzeErrorGenes, createErrorGeneTags, createWeaknessPlan } from '../services/errorGeneService';
import { enqueueAiRequest } from '../services/aiOfflineQueue';
import { clearDeletedRecord, purgeDeletedRecordsFromCloud, recordDeletedRecord } from '../services/sync/practiceDelete';
import { clearQueuedEntityDelete, flushPendingEntities, queueEntityDelete } from '../services/sync/entitySync';
import { flushPendingSync } from '../services/sync/practiceSync';
import { calculateNextReview, mapToQuality, type SM2Quality } from '../services/sm2Service';
import { getCurrentExamDday } from '../services/adaptiveReviewService';
import { adjustInterval } from '../services/intervalService';
import toast from 'react-hot-toast';
import { getQuestionById } from '../data/questions';
import { safeId } from '../utils/uuid';
import type { PracticeRecord, WeaknessPlan, ErrorGeneTag, PracticeSession, RepairPhase, ErrorGeneCategory, MasteryLevel } from '../types';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

function calcMastery(plan: WeaknessPlan): number {
  if (plan.phase === 'mastered') return 100;
  if (plan.practiceCount === 0) return 0;
  const accuracy = plan.correctCount / plan.practiceCount;
  const phaseBonus = { detected: 0, learning: 15, practicing: 30, reviewing: 60, mastered: 100 };
  const base = accuracy * 60 + phaseBonus[plan.phase] * 0.4;
  return Math.min(Math.round(base), 99);
}

export function isStubbornRecord(record: PracticeRecord): boolean {
  return record.reviewedCount >= 3;
}

function nextPhase(current: RepairPhase): RepairPhase {
  const phases: RepairPhase[] = ['detected', 'learning', 'practicing', 'reviewing', 'mastered'];
  const idx = phases.indexOf(current);
  return idx < phases.length - 1 ? phases[idx + 1] ?? current : current;
}

const REVIEW_INTERVALS = [1, 3, 7, 14, 30];

export function deriveMasteryLevel(record: PracticeRecord, plan?: WeaknessPlan): MasteryLevel {
  if (!plan) return record.reviewedCount === 0 ? 'new' : 'failing';
  if (plan.phase === 'mastered') return 'mastered';
  if (plan.mastery >= 80) return 'learning';
  if (plan.mastery >= 50) return 'struggling';
  return 'failing';
}

interface DeletedSnapshot {
  record: PracticeRecord;
  genes: ErrorGeneTag[];
  planPatches: { plan: WeaknessPlan; removedRecordId: string }[];
  // 删除时被清整的计划在 tasks.linkedWeaknessPlanIds 中的引用快照（undo 还原用）
  taskLinkSnapshots: { taskId: string; ids: string[] }[];
}

interface WrongNoteState {
  // 错题
  records: PracticeRecord[];
  isLoading: boolean;
  selectedSubject: string | null;

  // 补弱计划
  plans: WeaknessPlan[];
  plansLoading: boolean;
  genes: ErrorGeneTag[];

  // 练习会话
  activeSession: PracticeSession | null;

  // 撤销栈
  deletedStack: DeletedSnapshot[];

  // 错题方法
  fetchRecords: (subject?: string) => Promise<void>;
  markAsReviewed: (recordId: string, quality?: SM2Quality) => Promise<void>;
  deleteRecord: (recordId: string) => Promise<void>;
  undoDelete: () => Promise<boolean>;
  recordExplanationViewed: (recordId: string) => Promise<void>;
  getStats: () => { total: number; due: number; thisWeek: number };

  // 补弱方法
  fetchPlans: () => Promise<void>;
  fetchGenes: (recordId?: string) => Promise<void>;
  getGenesByQuestionId: (questionId: string) => Promise<ErrorGeneTag[]>;
  processWrongAnswer: (record: PracticeRecord) => Promise<boolean>;
  processCorrectAnswer: (subject: string, knowledgePoint: string, errorCategory: ErrorGeneCategory) => Promise<void>;
  /** 判对历史错题后按记录 id 反查关联计划并推进（查库，不依赖内存 plans——
   *  fetchPlans 仅突破页调用，直接读内存会导致进度静默丢失）。返回推进的计划数 */
  processCorrectAnswerForRecords: (recordIds: string[]) => Promise<number>;
  advancePhase: (planId: string) => Promise<void>;
  getDueReviews: () => WeaknessPlan[];
  getTodayReviewQueue: () => PracticeRecord[];
  getPlansBySubject: (subject: string) => WeaknessPlan[];
  getWrongNotesByPaper: () => Map<string, PracticeRecord[]>;
  getWrongNotesByKnowledgePoint: () => Map<string, PracticeRecord[]>;

  // 会话方法
  startSession: (subject: string) => Promise<void>;
  recordSessionAnswer: (questionId: string, isCorrect: boolean) => Promise<void>;
  endSession: () => Promise<void>;
  getAdaptiveDifficulty: () => 'easy' | 'medium' | 'hard';
}

export const useWrongNoteStore = create<WrongNoteState>((set, get) => ({
  // 错题状态
  records: [],
  isLoading: false,
  selectedSubject: null,

  // 补弱状态
  plans: [],
  plansLoading: false,
  genes: [],

  // 会话状态
  activeSession: null,

  // 撤销栈
  deletedStack: [],

  // ==================== 错题方法 ====================

  fetchRecords: async (subject) => {
    set({ isLoading: true, selectedSubject: subject || null });
    const userId = getUserId();
    let collection = db.practiceRecords.where('userId').equals(userId);
    if (subject) {
      collection = collection.and(r => r.subject === subject);
    }
    const records = await collection.toArray();
    const wrongOnly = records.filter(r => !r.isCorrect);
    const deduped = new Map<string, PracticeRecord>();
    for (const record of wrongOnly) {
      const existing = deduped.get(record.questionId);
      if (!existing || record.answeredAt > existing.answeredAt) {
        deduped.set(record.questionId, record);
      }
    }
    set({ records: [...deduped.values()].sort((a, b) => b.answeredAt - a.answeredAt), isLoading: false });
  },

  markAsReviewed: async (recordId, quality?: SM2Quality) => {
    const record = get().records.find(r => r.id === recordId);
    if (!record) return;
    const now = Date.now();

    const currentProgress = record.sm2EfFactor != null
      ? {
          questionId: record.questionId,
          efFactor: record.sm2EfFactor,
          interval: record.sm2Interval ?? 1,
          repetitions: record.sm2Repetitions ?? 0,
          nextReviewAt: record.nextReviewAt ?? now,
          lastReviewAt: record.lastReviewedAt ?? record.answeredAt,
          lastQuality: (record.sm2LastQuality ?? 3) as SM2Quality,
        }
      : null;

    const q: SM2Quality = quality ?? mapToQuality(
      record.isCorrect,
      record.userAnswer,
      record.correctAnswer,
    );

    const sm2 = calculateNextReview(currentProgress, record.questionId, q);

    const examDday = getCurrentExamDday();
    const isCorrectReview = q >= 3;
    const intervalResult = adjustInterval({
      sm2IntervalDays: sm2.interval,
      isCorrect: isCorrectReview,
      examDday,
      errorGene: isCorrectReview ? undefined : record.errorGene,
      isColdStart: false,
    });
    const finalNextReviewAt = now + intervalResult.finalIntervalDays * 24 * 60 * 60 * 1000;

    await db.practiceRecords.update(recordId, {
      reviewedCount: record.reviewedCount + 1,
      lastReviewedAt: now,
      nextReviewAt: finalNextReviewAt,
      sm2EfFactor: sm2.efFactor,
      sm2Interval: intervalResult.finalIntervalDays,
      sm2Repetitions: sm2.repetitions,
      sm2LastQuality: sm2.lastQuality,
      intervalBase: intervalResult.baseInterval,
      intervalFinal: intervalResult.finalIntervalDays,
      urgencyMultiplier: intervalResult.urgencyMultiplier,
      errorCompression: intervalResult.errorCompression,
    });
    await get().fetchRecords(get().selectedSubject || undefined);
  },

  deleteRecord: async (recordId) => {
    const record = get().records.find(r => r.id === recordId);
    if (!record) return;

    const genes = await db.errorGenes.where('recordId').equals(recordId).toArray();
    const allPlans = await db.weakPlans.toArray();
    const planPatches = allPlans
      .filter(p => p.recordIds.includes(recordId))
      .map(p => ({ plan: { ...p, recordIds: [...p.recordIds] }, removedRecordId: recordId }));
    const deletedPlanIds: string[] = [];
    const taskLinkSnapshots: { taskId: string; ids: string[] }[] = [];

    await db.transaction(
      'rw',
      db.practiceRecords, db.errorGenes, db.weakPlans, db.tasks,
      async () => {
        await db.practiceRecords.delete(recordId);
        await db.errorGenes.where('recordId').equals(recordId).delete();

        for (const plan of allPlans) {
          if (plan.recordIds.includes(recordId)) {
            const remaining = plan.recordIds.filter(id => id !== recordId);
            if (remaining.length === 0) {
              await db.weakPlans.delete(plan.id);
              deletedPlanIds.push(plan.id);
            } else {
              await db.weakPlans.update(plan.id, { recordIds: remaining, syncStatus: 'pending', updatedAt: Date.now() });
            }
          }
        }

        // 任务反向引用清理：被整删的计划从 tasks.linkedWeaknessPlanIds 移除（防悬空），
        // 快照供 undoDelete 还原
        if (deletedPlanIds.length > 0) {
          const deletedSet = new Set(deletedPlanIds);
          const tasks = await db.tasks.toArray();
          for (const task of tasks) {
            if (task.linkedWeaknessPlanIds?.some(id => deletedSet.has(id))) {
              taskLinkSnapshots.push({ taskId: task.id, ids: [...task.linkedWeaknessPlanIds] });
              await db.tasks.update(task.id, {
                linkedWeaknessPlanIds: task.linkedWeaknessPlanIds.filter(id => !deletedSet.has(id)),
              });
            }
          }
        }
      },
    );

    set((state) => ({
      records: state.records.filter(r => r.id !== recordId),
      genes: state.genes.filter(g => g.recordId !== recordId),
      // 与 DB 事务保持一致：从计划中移除该 recordId，仅当计划无剩余记录时才丢弃
      plans: state.plans
        .map(p => p.recordIds.includes(recordId)
          ? { ...p, recordIds: p.recordIds.filter(id => id !== recordId) }
          : p)
        .filter(p => p.recordIds.length > 0),
      deletedStack: [...state.deletedStack, { record, genes, planPatches, taskLinkSnapshots }].slice(-5),
    }));

    // 删除传播：写入墓碑并尝试清除服务端副本，否则下行拉取"补缺失"会复活该记录。
    // 'main'（未登录期）记录不上云，无需墓碑。被清空随之整删的计划同样入实体墓碑队列
    if (record.userId !== 'main') {
      recordDeletedRecord(record.userId, recordId);
      const entityDeletedAt = Date.now();
      for (const planId of deletedPlanIds) {
        queueEntityDelete(record.userId, 'weak_plan', planId, entityDeletedAt);
      }
      void purgeDeletedRecordsFromCloud(record.userId);
      void flushPendingEntities();
    }
  },

  undoDelete: async () => {
    const { deletedStack } = get();
    if (deletedStack.length === 0) return false;

    const snapshot = deletedStack[deletedStack.length - 1];
    if (!snapshot) return false;
    // 撤销删除：清除墓碑，避免后续 purge 误删服务端副本；若记录曾已上传（synced），
    // 置回 pending 重推——purge 可能已抢先删除服务端副本，重推可按原 client_id 重建
    // （服务端对既存行幂等跳过，重复上传无副作用）
    const restoredRecord = snapshot.record.syncStatus === 'synced'
      ? { ...snapshot.record, syncStatus: 'pending' as const }
      : snapshot.record;
    if (restoredRecord.userId !== 'main') clearDeletedRecord(restoredRecord.userId, restoredRecord.id);
    await db.transaction('rw', db.practiceRecords, db.errorGenes, db.weakPlans, db.tasks, async () => {
      await db.practiceRecords.put(restoredRecord);
      if (snapshot.genes.length > 0) {
        await db.errorGenes.bulkPut(snapshot.genes);
      }
      for (const patch of snapshot.planPatches) {
        const existing = await db.weakPlans.get(patch.plan.id);
        if (existing) {
          await db.weakPlans.update(patch.plan.id, {
            recordIds: [...new Set([...existing.recordIds, patch.removedRecordId])],
            syncStatus: 'pending',
            updatedAt: Date.now(),
          });
        } else {
          await db.weakPlans.put({ ...patch.plan, syncStatus: 'pending', updatedAt: Date.now() });
          // 计划曾被整删入墓碑队列：撤销后清除，避免墓碑重推误删（漏清也有服务端 LWW 兜底）
          if (restoredRecord.userId !== 'main') {
            clearQueuedEntityDelete(restoredRecord.userId, 'weak_plan', patch.plan.id);
          }
        }
      }
      // 还原删除时清理掉的任务反向引用（快照即删除前真值，整体覆盖）
      for (const link of snapshot.taskLinkSnapshots ?? []) {
        const task = await db.tasks.get(link.taskId);
        if (task) {
          await db.tasks.update(link.taskId, { linkedWeaknessPlanIds: [...new Set(link.ids)] });
        }
      }
    });

    set((state) => ({
      records: [...state.records, restoredRecord].sort((a, b) => b.answeredAt - a.answeredAt),
      genes: [...state.genes, ...snapshot.genes],
      plans: (() => {
        const planMap = new Map(state.plans.map(p => [p.id, p]));
        for (const patch of snapshot.planPatches) {
          const existing = planMap.get(patch.plan.id);
          if (existing) {
            planMap.set(patch.plan.id, {
              ...existing,
              recordIds: [...new Set([...existing.recordIds, patch.removedRecordId])],
            });
          } else {
            planMap.set(patch.plan.id, patch.plan);
          }
        }
        return Array.from(planMap.values());
      })(),
      deletedStack: state.deletedStack.slice(0, -1),
    }));

    if (restoredRecord.syncStatus === 'pending') void flushPendingSync();
    toast.success('已撤销删除');
    return true;
  },

  recordExplanationViewed: async (recordId) => {
    const record = get().records.find(r => r.id === recordId);
    if (!record) return;

    await db.practiceRecords.update(recordId, {
      explanationViewedAt: Date.now(),
      explanationViewedCount: (record.explanationViewedCount ?? 0) + 1,
    });
  },

  getStats: () => {
    const { records } = get();
    const total = records.length;
    const now = Date.now();
    const due = records.filter(r => !r.nextReviewAt || r.nextReviewAt <= now).length;
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = records.filter(r => r.answeredAt >= weekAgo).length;
    return { total, due, thisWeek };
  },

  // ==================== 补弱方法 ====================

  fetchPlans: async () => {
    set({ plansLoading: true });
    const userId = getUserId();
    const plans = await db.weakPlans.where('userId').equals(userId).toArray();
    plans.sort((a, b) => {
      const order = { detected: 0, learning: 1, practicing: 2, reviewing: 3, mastered: 4 };
      return order[a.phase] - order[b.phase];
    });
    set({ plans, plansLoading: false });
  },

  fetchGenes: async (recordId) => {
    if (recordId) {
      const genes = await db.errorGenes.where('recordId').equals(recordId).toArray();
      set({ genes });
    } else {
      const genes = await db.errorGenes.toArray();
      set({ genes });
    }
  },

  // 按题目ID查询历史错因基因（错因复发预警用）
  // 两步查询：先按 questionId 查历史错题记录，再用 recordIds 查 errorGenes
  getGenesByQuestionId: async (questionId) => {
    const userId = getUserId();
    const records = await db.practiceRecords
      .where('questionId').equals(questionId)
      .and((r) => r.userId === userId && r.isCorrect === false)
      .toArray();
    if (records.length === 0) return [];
    const recordIds = records.map((r) => r.id);
    const genes = await db.errorGenes.where('recordId').anyOf(recordIds).toArray();
    // 按创建时间倒序，最近错因在前
    return genes.sort((a, b) => b.createdAt - a.createdAt);
  },

  processWrongAnswer: async (record) => {
    // AI 调用由后端编排，无需本地设置守卫（BYOK API Key 检查已随 d3991bf8 下线）
    const question = getQuestionById(record.questionId);
    const result = await analyzeErrorGenes(record, question);
    if (!result) {
      // 诊断失败(429/网络/输出不合法):入离线队列待重试,避免错题永远缺失错因标签。
      // 重试复用本方法(队列 handler 调用),按 recordId 去重防止重试风暴。
      // userId 以记录归属为准戳记：消费时按账号过滤，防止他人会话代跑
      await enqueueAiRequest('errorGeneDiagnosis', { recordId: record.id }, record.userId);
      return false;
    }

    const primaryGene = result.genes[0];
    if (primaryGene) {
      try {
        // 只回写诊断字段，绝不覆盖 sm2 复习进度字段（避免与 markAsReviewed 竞态）
        await db.practiceRecords.update(record.id, {
          errorGene: primaryGene.category,
          errorGeneConfidence: primaryGene.confidence,
        });
      } catch (e) {
        console.error('[processWrongAnswer] failed to backfill error gene:', e);
      }
    }

    const tags = createErrorGeneTags(result, record.id);
    const plans = createWeaknessPlan(result, record, getUserId());

    for (const tag of tags) {
      const existing = await db.errorGenes.get(tag.id);
      if (!existing) await db.errorGenes.add(tag);
    }

    // 错因标签随行：诊断通常晚于记录首次上报（synced），把记录置回 pending 触发重推，
    // 服务端对既有行只补写 data.errorGenes（insert-only 语义不变），pull 端跨设备可恢复
    const fresh = await db.practiceRecords.get(record.id);
    if (fresh?.syncStatus === 'synced') {
      await db.practiceRecords.update(record.id, { syncStatus: 'pending' });
      void flushPendingSync();
    }

    for (const plan of plans) {
      const existing = await db.weakPlans.get(plan.id);
      if (existing) {
        const phase: RepairPhase = existing.phase === 'detected' ? 'learning' : existing.phase;
        const updated: WeaknessPlan = {
          ...existing,
          recordIds: [...new Set([...existing.recordIds, record.id])],
          practiceCount: existing.practiceCount + 1,
          lastPracticedAt: Date.now(),
          phase,
          learningMaterial: plan.learningMaterial || existing.learningMaterial,
          practiceStrategy: plan.practiceStrategy || existing.practiceStrategy,
          consecutiveWrong: existing.consecutiveWrong + 1,
          consecutiveCorrect: 0,
        };
        updated.mastery = calcMastery(updated);
        const phaseIdx = ['detected', 'learning', 'practicing', 'reviewing', 'mastered'].indexOf(updated.phase);
        updated.nextReviewAt = Date.now() + (REVIEW_INTERVALS[Math.min(phaseIdx, REVIEW_INTERVALS.length - 1)] ?? 1) * 24 * 60 * 60 * 1000;
        await db.weakPlans.put({ ...updated, syncStatus: 'pending', updatedAt: Date.now() });
      } else {
        await db.weakPlans.add({ ...plan, syncStatus: 'pending', updatedAt: Date.now() });
      }
    }
    // 计划有变更：立即触发实体同步冲刷（60s 定时器兜底）
    void flushPendingEntities();

    await get().fetchPlans();
    // 保留当前科目过滤：无参调用会把 selectedSubject 重置为 null，导致错题列表丢失筛选
    await get().fetchRecords(get().selectedSubject || undefined);
    return true;
  },

  processCorrectAnswer: async (subject, knowledgePoint, errorCategory) => {
    // planId 必须与 createWeaknessPlan 的 id 规则一致(userId 前缀,多账号隔离)
    const planId = `${getUserId()}:${subject}-${knowledgePoint}-${errorCategory}`
      .replace(/\s+/g, '-')
      .toLowerCase();
    const existing = await db.weakPlans.get(planId);
    if (!existing) return;

    const updated = {
      ...existing,
      practiceCount: existing.practiceCount + 1,
      correctCount: existing.correctCount + 1,
      consecutiveCorrect: existing.consecutiveCorrect + 1,
      consecutiveWrong: 0,
      lastPracticedAt: Date.now(),
    };
    updated.mastery = calcMastery(updated);

    if (updated.consecutiveCorrect >= 3 && updated.mastery >= 70 && updated.phase !== 'mastered') {
      updated.phase = nextPhase(updated.phase);
      updated.consecutiveCorrect = 0;
    }
    if (updated.mastery >= 90 && updated.phase === 'reviewing') {
      updated.phase = 'mastered';
      updated.masteredAt = Date.now();
    }

    const phaseIdx = ['detected', 'learning', 'practicing', 'reviewing', 'mastered'].indexOf(updated.phase);
    updated.nextReviewAt = Date.now() + (REVIEW_INTERVALS[Math.min(phaseIdx, REVIEW_INTERVALS.length - 1)] || 1) * 24 * 60 * 60 * 1000;

    await db.weakPlans.put({ ...updated, syncStatus: 'pending', updatedAt: Date.now() });
    // 计划有变更：立即触发实体同步冲刷（60s 定时器兜底）
    void flushPendingEntities();
    await get().fetchPlans();
  },

  processCorrectAnswerForRecords: async (recordIds) => {
    if (recordIds.length === 0) return 0;
    // 查库反查关联计划：fetchPlans 仅突破页调用，内存 plans 常为空，
    // 直接读内存会导致判对旧错题时计划进度静默不推进
    const recordIdSet = new Set(recordIds);
    const linkedPlans = (await db.weakPlans.toArray())
      .filter(p => p.recordIds.some(rid => recordIdSet.has(rid)));
    for (const plan of linkedPlans) {
      await get().processCorrectAnswer(plan.subject, plan.knowledgePoint, plan.errorCategory);
    }
    return linkedPlans.length;
  },

  advancePhase: async (planId) => {
    const existing = await db.weakPlans.get(planId);
    if (!existing) return;
    const newPhase = nextPhase(existing.phase);
    await db.weakPlans.update(planId, {
      phase: newPhase,
      mastery: calcMastery({ ...existing, phase: newPhase }),
      ...(newPhase === 'mastered' ? { masteredAt: Date.now() } : {}),
      syncStatus: 'pending',
      updatedAt: Date.now(),
    });
    void flushPendingEntities();
    await get().fetchPlans();
  },

  getDueReviews: () => {
    const { plans } = get();
    const now = Date.now();
    return plans.filter(p => p.phase !== 'mastered' && p.nextReviewAt <= now)
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  },

  getTodayReviewQueue: () => {
    const { records, plans } = get();
    const now = Date.now();

    // Build a map from recordId to plan (plans link via recordIds)
    const planByRecordId = new Map<string, WeaknessPlan>();
    for (const plan of plans) {
      for (const rid of plan.recordIds) {
        planByRecordId.set(rid, plan);
      }
    }

    // Filter: all wrong records that are "due"
    const wrongRecords = records.filter(r => !r.isCorrect);
    const dueRecords = wrongRecords.filter(record => {
      const plan = planByRecordId.get(record.id);
      if (plan) {
        return plan.phase !== 'mastered' && plan.nextReviewAt <= now;
      }
      // No plan exists: due if never reviewed
      return record.reviewedCount === 0;
    });

    // Enrich with masteryLevel and isStubborn, then sort
    const enriched = dueRecords.map(record => {
      const plan = planByRecordId.get(record.id);
      const masteryLevel = deriveMasteryLevel(record, plan);

      const isStubborn = isStubbornRecord(record);

      return { ...record, masteryLevel, isStubborn };
    });

    // Sort: 同科目聚集 → 逾期天数降序 → 复习次数升序
    enriched.sort((a, b) => {
      if (a.subject !== b.subject) return a.subject.localeCompare(b.subject);
      const aPlan = planByRecordId.get(a.id);
      const bPlan = planByRecordId.get(b.id);
      const aOverdue = aPlan ? now - aPlan.nextReviewAt : now - a.answeredAt;
      const bOverdue = bPlan ? now - bPlan.nextReviewAt : now - b.answeredAt;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return a.reviewedCount - b.reviewedCount;
    });

    return enriched;
  },

  getPlansBySubject: (subject) => {
    return get().plans.filter(p => p.subject === subject);
  },

  getWrongNotesByPaper: () => {
    const { records } = get();
    const wrongOnly = records.filter(r => !r.isCorrect);
    const byPaper = new Map<string, PracticeRecord[]>();

    for (const record of wrongOnly) {
      const key = record.sourceLabel || record.source || '未知来源';
      const list = byPaper.get(key) || [];
      list.push(record);
      byPaper.set(key, list);
    }

    // 组内按题号排序（questionId 末尾数字）
    for (const list of byPaper.values()) {
      list.sort((a, b) => {
        const aNum = parseInt(a.questionId.match(/(\d+)$/)?.[1] || '0', 10);
        const bNum = parseInt(b.questionId.match(/(\d+)$/)?.[1] || '0', 10);
        return aNum - bNum;
      });
    }

    const sorted = new Map(
      [...byPaper.entries()].sort((a, b) => {
        const aYear = parseInt(a[0].match(/\d{4}/)?.[0] || '0');
        const bYear = parseInt(b[0].match(/\d{4}/)?.[0] || '0');
        return bYear - aYear;
      })
    );
    return sorted;
  },

  getWrongNotesByKnowledgePoint: () => {
    const { records, plans } = get();
    const wrongOnly = records.filter(r => !r.isCorrect);

    const kpByRecordId = new Map<string, string>();
    for (const plan of plans) {
      for (const rid of plan.recordIds) {
        kpByRecordId.set(rid, plan.knowledgePoint);
      }
    }

    const byKP = new Map<string, PracticeRecord[]>();
    for (const record of wrongOnly) {
      const kp = kpByRecordId.get(record.id) || record.chapter || '未分类';
      const list = byKP.get(kp) || [];
      list.push(record);
      byKP.set(kp, list);
    }

    // 组内按题号排序
    for (const list of byKP.values()) {
      list.sort((a, b) => {
        const aNum = parseInt(a.questionId.match(/(\d+)$/)?.[1] || '0', 10);
        const bNum = parseInt(b.questionId.match(/(\d+)$/)?.[1] || '0', 10);
        return aNum - bNum;
      });
    }

    const sorted = new Map(
      [...byKP.entries()].sort((a, b) => b[1].length - a[1].length)
    );
    return sorted;
  },

  // ==================== 会话方法 ====================

  startSession: async (subject) => {
    const existing = get().activeSession;
    if (existing) {
      await db.practiceSessions.delete(existing.id);
    }
    const session: PracticeSession = {
      id: safeId(),
      userId: getUserId(),
      subject,
      startedAt: Date.now(),
      currentDifficulty: 'medium',
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      questionIds: [],
    };
    await db.practiceSessions.add(session);
    set({ activeSession: session });
  },

  recordSessionAnswer: async (questionId, isCorrect) => {
    const { activeSession } = get();
    if (!activeSession) return;

    const updated: PracticeSession = {
      ...activeSession,
      totalAnswered: activeSession.totalAnswered + 1,
      totalCorrect: activeSession.totalCorrect + (isCorrect ? 1 : 0),
      questionIds: [...activeSession.questionIds, questionId],
      consecutiveCorrect: isCorrect ? activeSession.consecutiveCorrect + 1 : 0,
      consecutiveWrong: isCorrect ? 0 : activeSession.consecutiveWrong + 1,
    };

    let newDifficulty = updated.currentDifficulty;
    if (updated.consecutiveCorrect >= 3) {
      newDifficulty = newDifficulty === 'easy' ? 'medium' : newDifficulty === 'medium' ? 'hard' : 'hard';
      updated.consecutiveCorrect = 0;
    }
    if (updated.consecutiveWrong >= 2) {
      newDifficulty = newDifficulty === 'hard' ? 'medium' : newDifficulty === 'medium' ? 'easy' : 'easy';
      updated.consecutiveWrong = 0;
    }
    updated.currentDifficulty = newDifficulty;

    // 会话行可能已被并发 startSession 删除(双标签页):不再 put 回僵尸行
    const exists = await db.practiceSessions.get(activeSession.id);
    if (!exists) {
      set({ activeSession: null });
      return;
    }
    await db.practiceSessions.put(updated);
    set({ activeSession: updated });
  },

  endSession: async () => {
    const { activeSession } = get();
    if (!activeSession) return;
    await db.practiceSessions.update(activeSession.id, { endedAt: Date.now() });
    set({ activeSession: null });
  },

  getAdaptiveDifficulty: () => {
    return get().activeSession?.currentDifficulty || 'medium';
  },
}));
