import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QuotaError, streamChat, streamExplain, ragChat, ragExplain, ragGenerateQuestions, ragExplainStream, ragExplainDiagnose, type ExplainQuestion } from '../streamService';

describe('QuotaError', () => {
  it('从后端 429 响应构造完整用量信息', () => {
    const err = new QuotaError('今日 AI 调用次数已用尽', {
      used: 30,
      limit: 30,
      reset_at: '2026-06-25T00:00:00+08:00',
      upgrade_hint: '升级到 PRO 获取 200 次/天额度',
    });
    expect(err.used).toBe(30);
    expect(err.limit).toBe(30);
    expect(err.upgradeHint).toContain('升级到 PRO');
  });

  it('toUserMessage 生成友好提示（免费用户）', () => {
    const err = new QuotaError('今日 AI 调用次数已用尽', {
      used: 30,
      limit: 30,
      reset_at: '2026-06-25T00:00:00+08:00',
      upgrade_hint: '升级到 PRO 获取 200 次/天额度',
    });
    const msg = err.toUserMessage();
    expect(msg).toContain('已用 30/30 次');
    expect(msg).toContain('升级到 PRO');
  });

  it('toUserMessage 生成友好提示（付费用户无 upgrade_hint）', () => {
    const err = new QuotaError('今日 AI 调用次数已用尽', {
      used: 200,
      limit: 200,
      reset_at: '2026-06-25T00:00:00+08:00',
      upgrade_hint: null,
    });
    const msg = err.toUserMessage();
    expect(msg).toContain('已用 200/200 次');
    expect(msg).not.toContain('升级');
  });

  it('toUserMessage 处理零额度边界', () => {
    const err = new QuotaError('额度已用尽', {
      used: 0,
      limit: 0,
      reset_at: '',
      upgrade_hint: null,
    });
    const msg = err.toUserMessage();
    expect(msg).toContain('已用 0/0 次');
    expect(msg).toContain('明日 0:00 重置');
  });
});

describe('无 token 守卫', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('streamChat 无 token 时通过 onError 报错', async () => {
    let caughtError: Error | null = null;
    await streamChat('测试', '数据结构', [], {
      onToken: () => {},
      onDone: () => {},
      onError: (e) => {
        caughtError = e;
      },
    });
    expect(caughtError).not.toBeNull();
    expect(caughtError!.message).toContain('请先登录');
  });

  it('streamExplain 无 token 时通过 onError 报错', async () => {
    let caughtError: Error | null = null;
    await streamExplain(
      { text: '测试题目' },
      '数据结构',
      {
        onToken: () => {},
        onDone: () => {},
        onError: (e) => {
          caughtError = e;
        },
      },
    );
    expect(caughtError).not.toBeNull();
    expect(caughtError!.message).toContain('请先登录');
  });

  it('ragChat 无 token 时抛出清晰错误', async () => {
    await expect(ragChat('测试', '数据结构', [])).rejects.toThrow('请先登录');
  });

  it('ragExplain 无 token 时抛出清晰错误', async () => {
    await expect(ragExplain({ text: '测试' }, '数据结构')).rejects.toThrow('请先登录');
  });

  it('ragGenerateQuestions 无 token 时抛出清晰错误', async () => {
    await expect(ragGenerateQuestions('二叉树', '数据结构', 3)).rejects.toThrow('请先登录');
  });
});

describe('有 token 时的网络请求', () => {
  const mockToken = 'eyJhbGciOiJIUzI1NiJ9.test-token';

  beforeEach(() => {
    localStorage.setItem('daytrack-auth', JSON.stringify({
      state: { token: mockToken },
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('ragChat 处理 429 额度超限响应', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: async () => ({
        error: '今日 AI 调用次数已用尽',
        detail: {
          used: 30,
          limit: 30,
          reset_at: '2026-06-25T00:00:00+08:00',
          upgrade_hint: '升级到 PRO',
        },
      }),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    try {
      await ragChat('测试', '数据结构', []);
      expect(true).toBe(false); // 不应到达
    } catch (e) {
      expect(e).toBeInstanceOf(QuotaError);
      expect((e as QuotaError).used).toBe(30);
      expect((e as QuotaError).limit).toBe(30);
    }
  });

  it('ragChat 处理 429 但 detail 缺失时仍抛出 QuotaError', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: async () => ({ error: '额度已用尽' }),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    try {
      await ragChat('测试', '数据结构', []);
      expect(true).toBe(false);
    } catch (e) {
      expect(e).toBeInstanceOf(QuotaError);
      expect((e as QuotaError).used).toBe(0);
    }
  });

  it('ragChat 处理非 200 非 429 错误', async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      json: async () => ({}),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    await expect(ragChat('测试', '数据结构', [])).rejects.toThrow('请求失败: 500');
  });

  it('ragChat 处理 429 响应 JSON 解析失败', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: async () => { throw new Error('invalid json'); },
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    try {
      await ragChat('测试', '数据结构', []);
      expect(true).toBe(false);
    } catch (e) {
      expect(e).toBeInstanceOf(QuotaError);
    }
  });

  it('ragGenerateQuestions 处理 429 响应', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: async () => ({
        error: '请求过于频繁',
        detail: { used: 5, limit: 5, reset_at: '2026-06-25T00:01:00Z' },
      }),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    try {
      await ragGenerateQuestions('二叉树', '数据结构', 3);
      expect(true).toBe(false);
    } catch (e) {
      expect(e).toBeInstanceOf(QuotaError);
      expect((e as QuotaError).limit).toBe(5);
    }
  });

  it('ragGenerateQuestions 处理成功响应（空 questions 数组）', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: async () => ({}), // 无 questions 字段
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    const result = await ragGenerateQuestions('二叉树', '数据结构', 3);
    expect(result).toEqual([]);
  });

  it('ragChat 处理成功响应（空 answer 和 sources）', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: async () => ({}), // 无 answer/sources 字段
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    const result = await ragChat('测试', '数据结构', []);
    expect(result.answer).toBe('');
    expect(result.sources).toEqual([]);
  });

  it('ragExplain 处理成功响应', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: async () => ({
        answer: '这是解析内容',
        sources: [{ text: '来源1', score: 0.9, collection: 'textbook', metadata: {} }],
      }),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    const result = await ragExplain({ text: '题目' }, '数据结构');
    expect(result.answer).toBe('这是解析内容');
    expect(result.sources).toHaveLength(1);
  });

  it('streamChat 处理 429 通过 onError 回调', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: async () => ({
        error: '额度已用尽',
        detail: { used: 30, limit: 30, reset_at: '2026-06-25T00:00:00+08:00' },
      }),
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    let caughtError: Error | null = null;
    await streamChat('测试', '数据结构', [], {
      onToken: () => {},
      onDone: () => {},
      onError: (e) => { caughtError = e; },
    });

    expect(caughtError).toBeInstanceOf(QuotaError);
  });

  it('streamChat 处理非 200 非 429 通过 onError 回调', async () => {
    const mockResponse = {
      ok: false,
      status: 503,
      body: null,
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(mockResponse as unknown as Response);

    let caughtError: Error | null = null;
    await streamChat('测试', '数据结构', [], {
      onToken: () => {},
      onDone: () => {},
      onError: (e) => { caughtError = e; },
    });

    expect(caughtError).not.toBeNull();
    expect(caughtError!.message).toContain('请求失败');
  });
});

const mockQuestion: ExplainQuestion = {
  text: '测试题目',
  options: ['A. 选项1', 'B. 选项2'],
  answer: 'A',
  userAnswer: 'B',
  subject: 'os',
  chapter: '进程管理',
  questionId: 'q-1',
};

describe('ragExplainStream', () => {
  beforeEach(() => {
    localStorage.setItem('daytrack-auth', JSON.stringify({
      state: { token: 'fake-token' },
      version: 0,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('ExplainQuestion 接口包含 questionId/userAnswer/subject/chapter 字段', () => {
    const q: ExplainQuestion = {
      text: 'x', questionId: 'q1', userAnswer: 'A', subject: 'os', chapter: 'ch1',
    };
    expect(q.questionId).toBe('q1');
    expect(q.userAnswer).toBe('A');
  });

  it('ragExplainStream 应返回 explanation 和 sources', async () => {
    const encoder = new TextEncoder();
    const sseChunks = [
      encoder.encode('data: {"type":"token","content":"**为什么对**"}\n\n'),
      encoder.encode('data: {"type":"token","content":"：因为..."}\n\n'),
      encoder.encode('data: {"type":"done","sources":[]}\n\n'),
    ];
    const mockStream = new ReadableStream({
      start(controller) {
        sseChunks.forEach(c => controller.enqueue(c));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: mockStream,
    }));

    const result = await ragExplainStream(mockQuestion);
    expect(result.explanation).toContain('**为什么对**');
    expect(result.explanation).toContain('因为');
    expect(Array.isArray(result.sources)).toBe(true);
  });

  it('ragExplainDiagnose 应返回结构化错因对象', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        category: 'concept-forgotten',
        knowledge_point: '进程同步',
        reason: '混淆了进程和线程',
        confidence: 0.85,
        suggestion: '复习进程章节',
      }),
    }));

    const result = await ragExplainDiagnose(mockQuestion);
    expect(result.category).toBe('concept-forgotten');
    expect(result.knowledge_point).toBe('进程同步');
    expect(result.confidence).toBe(0.85);
  });

  it('ragExplainStream 在 401 时抛出错误', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      body: null,
    }));
    await expect(ragExplainStream(mockQuestion)).rejects.toThrow();
  });
});
