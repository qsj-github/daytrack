import { describe, it, expect } from 'vitest';
import type { AiExplanation } from '../../types';

describe('AiExplanation 类型', () => {
  it('AiExplanation 含 expiresAt 和 sources 字段', () => {
    const exp: AiExplanation = {
      id: 'exp-1',
      questionId: 'q-1',
      explanation: '解析内容',
      knowledgePoint: '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
      sources: ['[教材:进程管理] xxx'],
    };
    expect(exp.expiresAt).toBeGreaterThan(exp.createdAt);
    expect(Array.isArray(exp.sources)).toBe(true);
  });

  it('AiExplanation userAnswer 字段可选', () => {
    const exp: AiExplanation = {
      id: 'exp-2',
      questionId: 'q-2',
      explanation: '解析',
      knowledgePoint: '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
    };
    expect(exp.userAnswer).toBeUndefined();
  });
});
