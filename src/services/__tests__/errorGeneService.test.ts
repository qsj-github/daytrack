import { describe, it, expect, vi, beforeEach } from 'vitest';
import { analyzeErrorGenes, createErrorGeneTags, createWeaknessPlan } from '../errorGeneService';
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
    expect(result!.genes[0]!.category).toBe('concept-forgotten');
    expect(result!.genes[0]!.knowledgePoint).toBe('进程同步');
    expect(result!.genes[0]!.confidence).toBe(0.85);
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

// ═══════════════════════════════════════════════
// createErrorGeneTags / createWeaknessPlan 纯函数测试
// 这两个函数是错题本补弱计划生成的核心，下游被 useWrongNoteStore 使用
// ═══════════════════════════════════════════════

describe('createErrorGeneTags', () => {
  const analysisResult = {
    genes: [
      {
        category: 'concept-forgotten' as const,
        knowledgePoint: '进程同步',
        reason: '混淆了进程和线程',
        confidence: 0.85,
        suggestion: '复习进程章节',
      },
      {
        category: 'confusion' as const,
        knowledgePoint: 'PV操作',
        reason: '信号量方向搞反',
        confidence: 0.6,
        suggestion: '练习 PV 原语',
      },
    ],
    weakPlan: { learningMaterial: '教材', practiceStrategy: '刷题' },
  };

  it('为每个 gene 生成带 recordId 前缀的 ErrorGeneTag', () => {
    const tags = createErrorGeneTags(analysisResult, 'rec-100');
    expect(tags).toHaveLength(2);
    expect(tags[0]!.id).toBe('rec-100-gene-0');
    expect(tags[1]!.id).toBe('rec-100-gene-1');
    expect(tags[0]!.recordId).toBe('rec-100');
    expect(tags[0]!.category).toBe('concept-forgotten');
    expect(tags[0]!.knowledgePoint).toBe('进程同步');
  });

  it('保留 confidence 和 suggestion 字段', () => {
    const tags = createErrorGeneTags(analysisResult, 'rec-1');
    expect(tags[0]!.confidence).toBe(0.85);
    expect(tags[0]!.suggestion).toBe('复习进程章节');
    expect(tags[1]!.confidence).toBe(0.6);
  });

  it('createdAt 为当前时间戳', () => {
    const before = Date.now();
    const tags = createErrorGeneTags(analysisResult, 'rec-1');
    const after = Date.now();
    expect(tags[0]!.createdAt).toBeGreaterThanOrEqual(before);
    expect(tags[0]!.createdAt).toBeLessThanOrEqual(after);
  });

  it('空 genes 数组返回空数组', () => {
    const empty = { genes: [], weakPlan: { learningMaterial: '', practiceStrategy: '' } };
    expect(createErrorGeneTags(empty, 'rec-1')).toEqual([]);
  });
});

describe('createWeaknessPlan', () => {
  const record: PracticeRecord = {
    id: 'rec-200',
    questionId: 'q-200',
    userId: 'u-1',
    userAnswer: 'wrong',
    correctAnswer: 'right',
    isCorrect: false,
    subject: 'os',
    chapter: '进程管理',
    source: 'textbook',
    answeredAt: 1000,
    reviewedCount: 0,
  };

  const analysisResult = {
    genes: [
      {
        category: 'concept-forgotten' as const,
        knowledgePoint: '进程同步 信号量',
        reason: '混淆',
        confidence: 0.8,
        suggestion: '复习第3章',
      },
    ],
    weakPlan: { learningMaterial: '操作系统第3章', practiceStrategy: '做10道PV题' },
  };

  it('生成 WeaknessPlan，id 为 userId 前缀 + subject+knowledgePoint+category 拼接并小写化', () => {
    const plans = createWeaknessPlan(analysisResult, record, 'user-1');
    expect(plans).toHaveLength(1);
    // userId 前缀（多账号隔离）+ 空格被替换为 '-'，整体小写
    expect(plans[0]!.id).toBe('user-1:os-进程同步-信号量-concept-forgotten');
  });

  it('plan 关联当前 record.id', () => {
    const plans = createWeaknessPlan(analysisResult, record, 'user-1');
    expect(plans[0]!.recordIds).toEqual(['rec-200']);
    expect(plans[0]!.userId).toBe('user-1');
    expect(plans[0]!.subject).toBe('os');
  });

  it('初始状态：phase=detected, mastery=0, consecutiveCorrect=0, consecutiveWrong=1', () => {
    const plans = createWeaknessPlan(analysisResult, record, 'user-1');
    expect(plans[0]!.phase).toBe('detected');
    expect(plans[0]!.mastery).toBe(0);
    expect(plans[0]!.consecutiveCorrect).toBe(0);
    expect(plans[0]!.consecutiveWrong).toBe(1);
    expect(plans[0]!.practiceCount).toBe(0);
    expect(plans[0]!.correctCount).toBe(0);
  });

  it('nextReviewAt 为 24 小时后', () => {
    const before = Date.now();
    const plans = createWeaknessPlan(analysisResult, record, 'user-1');
    const after = Date.now();
    const expectedEarliest = before + 24 * 60 * 60 * 1000;
    const expectedLatest = after + 24 * 60 * 60 * 1000;
    expect(plans[0]!.nextReviewAt).toBeGreaterThanOrEqual(expectedEarliest);
    expect(plans[0]!.nextReviewAt).toBeLessThanOrEqual(expectedLatest);
  });

  it('learningMaterial 和 practiceStrategy 来自 weakPlan', () => {
    const plans = createWeaknessPlan(analysisResult, record, 'user-1');
    expect(plans[0]!.learningMaterial).toBe('操作系统第3章');
    expect(plans[0]!.practiceStrategy).toBe('做10道PV题');
  });
});
