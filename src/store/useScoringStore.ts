import { create } from 'zustand';
import toast from 'react-hot-toast';
import { db } from '@/lib/db';
import { api, type ScoringRequest, type ScoringResponse } from '@/services/api';
import type { PracticeQuestion, ScoredSubQuestion, EssayScoreCache } from '@/types';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';

/** 得分率阈值：≥ 此值视为 isCorrect=true */
const SCORE_PASS_THRESHOLD = 0.6;

/**
 * 计算 cacheId = sha256(questionId + "\0" + userAnswer) 前 16 字符（8 字节 hex）
 * 用 \0 分隔避免拼接歧义
 */
export async function computeCacheId(questionId: string, userAnswer: string): Promise<string> {
  const text = `${questionId}\0${userAnswer}`;
  const buf = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  const arr = Array.from(new Uint8Array(hashBuf));
  return arr.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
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
      await db.practiceRecords.update(recordId, {
        score: result.score,
        maxScore: result.maxScore,
        scoreRate,
        subScores: result.subScores,
        isCorrect,
      });

      // 4.5 评分完成后同步错题本/补弱计划
      // 简答题提交时未入错题本（isCorrect=false 仅表示"未评分"），
      // 评分后才根据 scoreRate 决定：判对→推进已有 plan；判错→入错题本
      const wrongStore = useWrongNoteStore.getState();
      if (isCorrect) {
        // 评分判对：查找该题历史错题记录，关联补弱计划并推进阶段
        const priorWrong = await db.practiceRecords
          .where('questionId').equals(questionId)
          .and(r => r.id !== recordId && !r.isCorrect)
          .toArray();
        const priorIds = new Set(priorWrong.map(r => r.id));
        for (const plan of wrongStore.plans) {
          if (plan.recordIds.some(rid => priorIds.has(rid))) {
            await wrongStore.processCorrectAnswer(
              plan.subject, plan.knowledgePoint, plan.errorCategory
            );
          }
        }
      } else {
        // 评分判错：读取更新后的 record 入错题本（触发错因分析 + 补弱计划）
        const updatedRecord = await db.practiceRecords.get(recordId);
        if (updatedRecord) {
          await wrongStore.processWrongAnswer(updatedRecord);
        }
      }

      // 5. 同步更新 usePracticeStore 的 results，让 finishPractice 能读到分数折算对题数
      const practiceStore = usePracticeStore.getState();
      const currentResult = practiceStore.results[questionId];
      if (currentResult) {
        usePracticeStore.setState({
          results: {
            ...practiceStore.results,
            [questionId]: {
              ...currentResult,
              score: result.score,
              maxScore: result.maxScore,
              isCorrect,
            },
          },
        });
      }

      set(s => ({
        scoreResults: { ...s.scoreResults, [questionId]: result },
      }));
    } catch (err) {
      // 评分失败（网络/AI 服务/缓存写入）— 友好提示，不让错误冒泡成未处理 Promise
      console.error('[scoreEssay] failed', err);
      const message = err instanceof Error ? err.message : 'AI 评分服务暂时不可用';
      toast.error(`评分失败：${message}，请稍后重试`);
    } finally {
      set(s => ({ scoring: { ...s.scoring, [questionId]: false } }));
    }
  },
}));
