import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateQuestions } from '../aiQuestionGenService';
import type { AppSettings } from '@/types';

vi.mock('../rag/streamService', () => ({
  ragGenerateQuestions: vi.fn(),
}));

import { ragGenerateQuestions } from '../rag/streamService';

const mockSettings = { id: 'test' } as unknown as AppSettings;

describe('aiQuestionGenService (RAG 版本)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('调用 ragGenerateQuestions 而非 callAI', async () => {
    const mockQuestions = [
      { text: '什么是二叉树？', options: ['A', 'B', 'C', 'D'], answer: 'A', explanation: '因为...' },
    ];
    vi.mocked(ragGenerateQuestions).mockResolvedValue(mockQuestions);

    const result = await generateQuestions(
      { subject: '数据结构', difficulty: 'easy', type: 'choice', count: 1, focusPoints: ['二叉树'] },
      mockSettings,
    );

    expect(ragGenerateQuestions).toHaveBeenCalledWith('二叉树', '数据结构', 1);
    expect(result).toHaveLength(1);
    expect(result[0].question).toBe('什么是二叉树？');
  });

  it('429 额度超限时抛出错误', async () => {
    vi.mocked(ragGenerateQuestions).mockRejectedValue(new Error('今日 AI 调用次数已用尽'));

    await expect(
      generateQuestions(
        { subject: '数据结构', difficulty: 'easy', type: 'choice', count: 1 },
        mockSettings,
      ),
    ).rejects.toThrow('今日 AI 调用次数已用尽');
  });

  it('不调用前端 recordUsage（由后端计数）', async () => {
    vi.mocked(ragGenerateQuestions).mockResolvedValue([]);
    await generateQuestions(
      { subject: '数据结构', difficulty: 'easy', type: 'choice', count: 1 },
      mockSettings,
    );
    expect(localStorage.getItem('daytrack-usage')).toBeNull();
  });
});
