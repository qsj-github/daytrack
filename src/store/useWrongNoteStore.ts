import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { useSettingsStore } from './useSettingsStore';
import { analyzeErrorGenes, createErrorGeneTags, createWeaknessPlan } from '../services/errorGeneService';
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

  // 错题方法
  fetchRecords: (subject?: string) => Promise<void>;
  markAsReviewed: (recordId: string) => Promise<void>;
  deleteRecord: (recordId: string) => Promise<void>;
  getStats: () => { total: number; due: number; thisWeek: number };

  // 补弱方法
  fetchPlans: () => Promise<void>;
  fetchGenes: (recordId?: string) => Promise<void>;
  processWrongAnswer: (record: PracticeRecord) => Promise<void>;
  processCorrectAnswer: (subject: string, knowledgePoint: string, errorCategory: ErrorGeneCategory) => Promise<void>;
  advancePhase: (planId: string) => Promise<void>;
  getDueReviews: () => WeaknessPlan[];
  getTodayReviewQueue: () => PracticeRecord[];
  getPlansBySubject: (subject: string) => WeaknessPlan[];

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
    set({ records: wrongOnly.sort((a, b) => b.answeredAt - a.answeredAt), isLoading: false });
  },

  markAsReviewed: async (recordId) => {
    const record = get().records.find(r => r.id === recordId);
    if (!record) return;
    const now = Date.now();
    const nextInterval = REVIEW_INTERVALS[Math.min(record.reviewedCount, REVIEW_INTERVALS.length - 1)];
    await db.practiceRecords.update(recordId, {
      reviewedCount: record.reviewedCount + 1,
      lastReviewedAt: now,
      nextReviewAt: now + nextInterval * 24 * 60 * 60 * 1000,
    });
    await get().fetchRecords(get().selectedSubject || undefined);
  },

  deleteRecord: async (recordId) => {
    await db.practiceRecords.delete(recordId);
    set((state) => ({ records: state.records.filter(r => r.id !== recordId) }));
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

  processWrongAnswer: async (record) => {
    const { settings } = useSettingsStore.getState();
    if (!settings?.aiApiKey) return;

    const question = getQuestionById(record.questionId);
    const result = await analyzeErrorGenes(record, question, settings);
    if (!result) return;

    const tags = createErrorGeneTags(result, record.id);
    const plans = createWeaknessPlan(result, record, getUserId());

    for (const tag of tags) {
      const existing = await db.errorGenes.get(tag.id);
      if (!existing) await db.errorGenes.add(tag);
    }

    for (const plan of plans) {
      const existing = await db.weakPlans.get(plan.id);
      if (existing) {
        await db.weakPlans.update(plan.id, {
          recordIds: [...new Set([...existing.recordIds, record.id])],
          practiceCount: existing.practiceCount,
          lastPracticedAt: Date.now(),
          phase: existing.phase === 'detected' ? 'learning' : existing.phase,
          learningMaterial: plan.learningMaterial || existing.learningMaterial,
          practiceStrategy: plan.practiceStrategy || existing.practiceStrategy,
          consecutiveWrong: existing.consecutiveWrong + 1,
          consecutiveCorrect: 0,
        });
      } else {
        await db.weakPlans.add(plan);
      }
    }

    await get().fetchPlans();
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

      // isStubborn: reviewedCount >= 3 AND last re-practice was still wrong
      const isStubborn = record.reviewedCount >= 3 && !record.isCorrect;

      return { ...record, masteryLevel, isStubborn };
    });

    // Sort: overdue days descending, then reviewedCount ascending
    enriched.sort((a, b) => {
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
