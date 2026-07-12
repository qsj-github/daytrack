import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { useSettingsStore } from './useSettingsStore';
import { analyzeErrorGenes, createErrorGeneTags, createWeaknessPlan } from '../services/errorGeneService';
import { calculateNextReview, mapToQuality, type SM2Quality } from '../services/sm2Service';
import { computeAdaptiveReviewForQuestion, getCurrentExamDday } from '../services/adaptiveReviewService';
import { adjustInterval } from '../services/intervalService';
import toast from 'react-hot-toast';
import { getQuestionById } from '../data/questions';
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
  return idx < phases.length - 1 ? phases[idx + 1] : current;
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

    await db.transaction('rw', db.practiceRecords, db.errorGenes, db.weakPlans, async () => {
      await db.practiceRecords.delete(recordId);
      await db.errorGenes.where('recordId').equals(recordId).delete();

      for (const plan of allPlans) {
        if (plan.recordIds.includes(recordId)) {
          const remaining = plan.recordIds.filter(id => id !== recordId);
          if (remaining.length === 0) {
            await db.weakPlans.delete(plan.id);
          } else {
            await db.weakPlans.update(plan.id, { recordIds: remaining });
          }
        }
      }
    });

    set((state) => ({
      records: state.records.filter(r => r.id !== recordId),
      genes: state.genes.filter(g => g.recordId !== recordId),
      // 与 DB 事务保持一致：从计划中移除该 recordId，仅当计划无剩余记录时才丢弃
      plans: state.plans
        .map(p => p.recordIds.includes(recordId)
          ? { ...p, recordIds: p.recordIds.filter(id => id !== recordId) }
          : p)
        .filter(p => p.recordIds.length > 0),
      deletedStack: [...state.deletedStack, { record, genes, planPatches }].slice(-5),
    }));
  },

  undoDelete: async () => {
    const { deletedStack } = get();
    if (deletedStack.length === 0) return false;

    const snapshot = deletedStack[deletedStack.length - 1];
    await db.transaction('rw', db.practiceRecords, db.errorGenes, db.weakPlans, async () => {
      await db.practiceRecords.put(snapshot.record);
      if (snapshot.genes.length > 0) {
        await db.errorGenes.bulkPut(snapshot.genes);
      }
      for (const patch of snapshot.planPatches) {
        const existing = await db.weakPlans.get(patch.plan.id);
        if (existing) {
          await db.weakPlans.update(patch.plan.id, {
            recordIds: [...new Set([...existing.recordIds, patch.removedRecordId])],
          });
        } else {
          await db.weakPlans.put(patch.plan);
        }
      }
    });

    set((state) => ({
      records: [...state.records, snapshot.record].sort((a, b) => b.answeredAt - a.answeredAt),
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
    // AI 调用改为后端编排，前端不再需要 API Key 检查
    const { settings } = useSettingsStore.getState();
    if (!settings) return false;

    const question = getQuestionById(record.questionId);
    const result = await analyzeErrorGenes(record, question);
    if (!result) return false;

    const primaryGene = result.genes[0];
    if (primaryGene) {
      try {
        const adaptive = await computeAdaptiveReviewForQuestion({
          userId: getUserId(),
          questionId: record.questionId,
          isCorrect: false,
          userAnswer: record.userAnswer,
          correctAnswer: record.correctAnswer,
          nodeId: record.nodeId,
          subject: record.subject,
          errorGene: primaryGene.category,
          excludeRecordId: record.id,
        });
        await db.practiceRecords.update(record.id, {
          errorGene: primaryGene.category,
          errorGeneConfidence: primaryGene.confidence,
          sm2EfFactor: adaptive.sm2.efFactor,
          sm2Interval: adaptive.sm2.interval,
          sm2Repetitions: adaptive.sm2.repetitions,
          sm2LastQuality: adaptive.sm2.lastQuality,
          nextReviewAt: adaptive.sm2.nextReviewAt,
          qFactorBreakdown: adaptive.recordFields.qFactorBreakdown,
          intervalBase: adaptive.recordFields.intervalBase,
          intervalFinal: adaptive.recordFields.intervalFinal,
          urgencyMultiplier: adaptive.recordFields.urgencyMultiplier,
          errorCompression: adaptive.recordFields.errorCompression,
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
        updated.nextReviewAt = Date.now() + REVIEW_INTERVALS[Math.min(phaseIdx, REVIEW_INTERVALS.length - 1)] * 24 * 60 * 60 * 1000;
        await db.weakPlans.put(updated);
      } else {
        await db.weakPlans.add(plan);
      }
    }

    await get().fetchPlans();
    await get().fetchRecords();
    return true;
  },

  processCorrectAnswer: async (subject, knowledgePoint, errorCategory) => {
    const planId = `${subject}-${knowledgePoint}-${errorCategory}`.replace(/\s+/g, '-').toLowerCase();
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

    await db.weakPlans.put(updated);
    await get().fetchPlans();
  },

  advancePhase: async (planId) => {
    const existing = await db.weakPlans.get(planId);
    if (!existing) return;
    const newPhase = nextPhase(existing.phase);
    await db.weakPlans.update(planId, {
      phase: newPhase,
      mastery: calcMastery({ ...existing, phase: newPhase }),
      ...(newPhase === 'mastered' ? { masteredAt: Date.now() } : {}),
    });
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
      id: crypto.randomUUID(),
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
