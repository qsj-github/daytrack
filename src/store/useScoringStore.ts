import { create } from 'zustand';
import toast from 'react-hot-toast';
import { db } from '@/lib/db';
import { api, type ScoringRequest, type ScoringResponse } from '@/services/api';
import type { PracticeQuestion, ScoredSubQuestion, EssayScoreCache, SM2Quality } from '@/types';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { useAuthStore } from '@/store/useAuthStore';
import { calculateNextReview } from '@/services/sm2Service';
import { getCurrentExamDday } from '@/services/adaptiveReviewService';
import { adjustInterval } from '@/services/intervalService';

// 与其他 store 保持一致：从内存 auth store 读取用户 id，
// 避免解析 localStorage persist 格式错误导致 userId 恒为 'local-user'、
// 简答题 SM-2 复习进度查不到而每次被重置
function getUserId(): string {
  return String(useAuthStore.getState().currentUser?.id ?? 'main');
}

/** 得分率阈值：≥ 此值视为 isCorrect=true */
const SCORE_PASS_THRESHOLD = 0.6;

/**
 * 计算 cacheId = sha256(questionId + "\0" + userAnswer) 前 16 字符（8 字节 hex）
 * 用 \0 分隔避免拼接歧义
 */
export async function computeCacheId(questionId: string, userAnswer: string): Promise<string> {
  const text = `${questionId}\0${userAnswer}`;
  // crypto.subtle 仅安全上下文可用;不可用时降级 FNV-1a(缓存 id 只要求确定性,
  // 不要求加密强度;两种路径输出同为 16 hex 字符,切换环境仅导致一次缓存未命中)
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const arr = Array.from(new Uint8Array(hashBuf));
    return arr.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return fnv1aHex16(text);
}

function fnv1aHex16(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

interface ScoreResult {
  score: number;
  maxScore: number;
  subScores: ScoredSubQuestion[];
}

interface ScoringState {
  /** questionId → 是否正在评分 */
  scoring: Record<string, boolean>;
  /** questionId → 评分结果（仅内存缓存，持久化在 db.essayScores） */
  scoreResults: Record<string, ScoreResult | undefined>;
  /** 评分 */
  scoreEssay: (question: PracticeQuestion, userAnswer: string, recordId: string) => Promise<void>;
}

export const useScoringStore = create<ScoringState>((set, get) => ({
  scoring: {},
  scoreResults: {},
  scoreEssay: async (question, userAnswer, recordId) => {
    const questionId = question.id;
    if (get().scoring[questionId]) return; // 防重复点击

    set(s => ({ scoring: { ...s.scoring, [questionId]: true } }));

    try {
      const cacheId = await computeCacheId(questionId, userAnswer);

      // 1. 查缓存
      const cached = await db.essayScores.get(cacheId);
      let result: ScoreResult;

      if (cached) {
        result = {
          score: cached.score,
          maxScore: cached.maxScore,
          subScores: cached.subScores ?? [],
        };
      } else {
        // 2. miss → 调 API
        const maxScore = question.maxScore ?? 10;
        const referenceAnswer = question.referenceAnswer || question.answer;
        const req: ScoringRequest = {
          questionId,
          questionType: question.type as 'essay' | 'short-answer' | 'translation' | 'writing',
          questionText: question.question,
          referenceAnswer,
          userAnswer,
          maxScore,
        };
        const resp: ScoringResponse = await api.scoreEssay(req);
        result = {
          score: resp.score,
          maxScore: resp.maxScore,
          subScores: resp.subScores.map(s => ({ ...s })),
        };

        // 3. 写缓存
        const cacheEntry: EssayScoreCache = {
          id: cacheId,
          questionId,
          userAnswer,
          score: result.score,
          maxScore: result.maxScore,
          subScores: result.subScores,
          scoredAt: Date.now(),
          modelVersion: 'v1',
        };
        await db.essayScores.put(cacheEntry);
      }

      // 4. 更新 PracticeRecord
      const scoreRate = result.maxScore > 0 ? result.score / result.maxScore : 0;
      const isCorrect = scoreRate >= SCORE_PASS_THRESHOLD;

      const scoreQuality = scoreRate >= 0.85 ? 5
        : scoreRate >= 0.7 ? 4
        : scoreRate >= 0.5 ? 3
        : scoreRate >= 0.3 ? 2
        : 1;

      const userId = getUserId();
      const priorSM2List = await db.practiceRecords
        .where('questionId').equals(questionId)
        .and(r => r.userId === userId && r.sm2EfFactor != null && r.id !== recordId)
        .toArray();
      priorSM2List.sort((a, b) => (a.answeredAt ?? 0) - (b.answeredAt ?? 0));
      const priorSM2 = priorSM2List.length > 0 ? priorSM2List[priorSM2List.length - 1] : undefined;
      const priorEfFactor = priorSM2?.sm2EfFactor ?? null;
      const currentSM2 = priorSM2 != null && priorEfFactor != null
        ? {
            questionId,
            efFactor: priorEfFactor,
            interval: priorSM2.sm2Interval ?? 1,
            repetitions: priorSM2.sm2Repetitions ?? 0,
            nextReviewAt: priorSM2.nextReviewAt ?? Date.now(),
            lastReviewAt: priorSM2.lastReviewedAt ?? priorSM2.answeredAt,
            lastQuality: (priorSM2.sm2LastQuality ?? 3) as SM2Quality,
          }
        : null;
      const quality = scoreQuality as SM2Quality;
      const sm2 = calculateNextReview(currentSM2, questionId, quality);

      const now = Date.now();
      const examDday = getCurrentExamDday();
      const intervalResult = adjustInterval({
        sm2IntervalDays: sm2.interval,
        isCorrect,
        examDday,
        isColdStart: !currentSM2,
      });
      const finalNextReviewAt = now + intervalResult.finalIntervalDays * 24 * 60 * 60 * 1000;

      await db.practiceRecords.update(recordId, {
        score: result.score,
        maxScore: result.maxScore,
        scoreRate,
        subScores: result.subScores,
        isCorrect,
        sm2EfFactor: sm2.efFactor,
        sm2Interval: intervalResult.finalIntervalDays,
        sm2Repetitions: sm2.repetitions,
        sm2LastQuality: sm2.lastQuality,
        nextReviewAt: finalNextReviewAt,
        intervalBase: intervalResult.baseInterval,
        intervalFinal: intervalResult.finalIntervalDays,
        urgencyMultiplier: intervalResult.urgencyMultiplier,
        errorCompression: intervalResult.errorCompression,
      });

      // 4.5 评分完成后同步错题本/补弱计划
      // 简答题提交时未入错题本（isCorrect=false 仅表示"未评分"），
      // 评分后才根据 scoreRate 决定：判对→推进已有 plan；判错→入错题本
      const wrongStore = useWrongNoteStore.getState();
      if (isCorrect) {
        // 评分判对：按该题历史错题记录 id 查库反查关联补弱计划并推进阶段
        // （内存 plans 仅突破页加载，直接读会静默丢失进度）
        const priorWrong = await db.practiceRecords
          .where('questionId').equals(questionId)
          .and(r => r.userId === userId && r.id !== recordId && !r.isCorrect)
          .toArray();
        const priorIds = priorWrong.map(r => r.id);
        if (priorIds.length > 0) {
          await wrongStore.processCorrectAnswerForRecords(priorIds);
        }
      } else {
        // 评分判错：读取更新后的 record 入错题本（触发错因分析 + 补弱计划）
        const updatedRecord = await db.practiceRecords.get(recordId);
        if (updatedRecord) {
          await wrongStore.processWrongAnswer(updatedRecord);
        }
      }

      // 5. 同步更新 usePracticeStore 的 results，让 finishPractice 能读到分数折算对题数
      // 函数式更新：await 期间其他题目的评分结果可能已写入，避免用过期快照覆盖丢失
      usePracticeStore.setState((practiceState) => {
        const currentResult = practiceState.results[questionId];
        if (!currentResult) return {};
        return {
          results: {
            ...practiceState.results,
            [questionId]: {
              ...currentResult,
              score: result.score,
              maxScore: result.maxScore,
              isCorrect,
            },
          },
        };
      });

      set(s => ({
        scoreResults: { ...s.scoreResults, [questionId]: result },
      }));
    } catch (err) {
      // 评分失败（网络/AI 服务/缓存写入）— 友好提示，不让错误冒泡成未处理 Promise
      console.error('[scoreEssay] failed', err);
      const message = err instanceof Error ? err.message : 'AI 评分服务暂时不可用';
      // 429：后端 detail 已含"次数已用尽 + 重置时间"，原文案直出，不叠加"请稍后重试"
      if ((err as { status?: number }).status === 429) {
        toast.error(message);
      } else {
        toast.error(`评分失败：${message}，请稍后重试`);
      }
    } finally {
      set(s => ({ scoring: { ...s.scoring, [questionId]: false } }));
    }
  },
}));
