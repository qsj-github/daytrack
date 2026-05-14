import { create } from 'zustand';
import { db } from '../lib/db';
import { useAuthStore } from './useAuthStore';
import { analyzeErrorGenes, createErrorGeneTags, createWeaknessPlan } from '../services/errorGeneService';
import { useSettingsStore } from './useSettingsStore';
import { getQuestionById } from '../data/questions';
import type { ErrorGeneTag, WeaknessPlan, PracticeSession, PracticeRecord, RepairPhase, ErrorGeneCategory } from '../types';

function getUserId(): string {
  return useAuthStore.getState().currentUser?.id || 'main';
}

interface WeaknessState {
  plans: WeaknessPlan[];
  genes: ErrorGeneTag[];
  activeSession: PracticeSession | null;
  isLoading: boolean;

  fetchPlans: () => Promise<void>;
  fetchGenes: (recordId?: string) => Promise<void>;

  /** 核心闭环入口：用户答错后自动调用 */
  processWrongAnswer: (record: PracticeRecord) => Promise<void>;

  /** 用户答对弱项题时调用，更新掌握度 */
  processCorrectAnswer: (subject: string, knowledgePoint: string, errorCategory: ErrorGeneCategory) => Promise<void>;

  /** 更新修复阶段 */
  advancePhase: (planId: string) => Promise<void>;

  /** 获取待复习的弱项列表 */
  getDueReviews: () => WeaknessPlan[];

  /** 获取指定科目的弱项 */
  getPlansBySubject: (subject: string) => WeaknessPlan[];

  /** 练习会话管理 */
  startSession: (subject: string) => Promise<void>;
  recordSessionAnswer: (questionId: string, isCorrect: boolean) => Promise<void>;
  endSession: () => Promise<void>;
  getAdaptiveDifficulty: () => 'easy' | 'medium' | 'hard';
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
  if (idx < phases.length - 1) return phases[idx + 1];
  return current;
}

export const useWeaknessStore = create<WeaknessState>((set, get) => ({
  plans: [],
  genes: [],
  activeSession: null,
  isLoading: false,

  fetchPlans: async () => {
    const userId = getUserId();
    const plans = await db.weakPlans.where('userId').equals(userId).toArray();
    plans.sort((a, b) => {
      const order = { detected: 0, learning: 1, practicing: 2, reviewing: 3, mastered: 4 };
      return order[a.phase] - order[b.phase];
    });
    set({ plans });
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

    const intervals = [1, 3, 7, 14, 30];
    const phaseIdx = ['detected', 'learning', 'practicing', 'reviewing', 'mastered'].indexOf(updated.phase);
    updated.nextReviewAt = Date.now() + (intervals[Math.min(phaseIdx, intervals.length - 1)] || 1) * 24 * 60 * 60 * 1000;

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

  getPlansBySubject: (subject) => {
    return get().plans.filter(p => p.subject === subject);
  },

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
