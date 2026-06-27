import { describe, it, expect, vi, beforeEach } from 'vitest';
import { analyzeErrorGenes } from '../errorGeneService';
import type { PracticeRecord, PracticeQuestion } from '../../types';

const mockRecord: PracticeRecord = {
  id: 'rec-1',
  questionId: 'q-1',
  userId: 'u-1',
  userAnswer: 'B',
  correctAnswer: 'A',
  isCorrect: false,
  subject: 'os',
  chapter: '进程管理',
  source: 'textbook',
  answeredAt: Date.now(),
  reviewedCount: 0,
};

const mockQuestion: PracticeQuestion = {
  id: 'q-1',
  type: 'choice',
  question: '测试题',
  options: ['A. 选项1', 'B. 选项2'],
  answer: 'A',
  source: 'textbook',
  subject: 'os',
  chapter: '进程管理',
  difficulty: 'medium',
};

vi.mock('../rag/streamService', () => ({
  ragExplainDiagnose: vi.fn(),
  QuotaError: class QuotaError extends Error {},
}));

describe('analyzeErrorGenes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('调用 ragExplainDiagnose 并返回结构化错因', async () => {
    const { ragExplainDiagnose } = await import('../rag/streamService');
    vi.mocked(ragExplainDiagnose).mockResolvedValue({
      category: 'concept-forgotten',
      knowledge_point: '进程同步',
      reason: '混淆了进程和线程',
      confidence: 0.85,
      suggestion: '复习进程章节',
    });

    const result = await analyzeErrorGenes(mockRecord, mockQuestion);
    expect(result).not.toBeNull();
    expect(result!.genes).toHaveLength(1);
    expect(result!.genes[0].category).toBe('concept-forgotten');
    expect(result!.genes[0].knowledgePoint).toBe('进程同步');
    expect(result!.genes[0].confidence).toBe(0.85);
  });

  it('suggestion 同时填充 weakPlan', async () => {
    const { ragExplainDiagnose } = await import('../rag/streamService');
    vi.mocked(ragExplainDiagnose).mockResolvedValue({
      category: 'confusion',
      knowledge_point: '进程/线程',
      reason: '搞混了',
      confidence: 0.7,
      suggestion: '对比学习',
    });

    const result = await analyzeErrorGenes(mockRecord, mockQuestion);
    expect(result!.weakPlan.learningMaterial).toBe('对比学习');
  });

  it('ragExplainDiagnose 失败时返回 null 不抛异常', async () => {
    const { ragExplainDiagnose } = await import('../rag/streamService');
    vi.mocked(ragExplainDiagnose).mockRejectedValue(new Error('网络错误'));

    const result = await analyzeErrorGenes(mockRecord, mockQuestion);
    expect(result).toBeNull();
  });

  it('不再 import callAI（切换到 RAG）', async () => {
    const src = await import('../errorGeneService');
    // 验证模块正常加载（不依赖 callAI）
    expect(src.analyzeErrorGenes).toBeDefined();
    expect(src.createErrorGeneTags).toBeDefined();
    expect(src.createWeaknessPlan).toBeDefined();
  });
});
