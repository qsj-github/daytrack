import { type AppSettings, type AiError, type AiSummary, type PracticeQuestion } from '../types';

const CORS_PROXY_BASE = 'https://corsproxy.io/?url=';

export function isAnthropicFormat(settings: AppSettings) {
  return settings.aiProvider === 'claude';
}

export function getBaseUrl(settings: AppSettings) {
  return settings.aiCustomBaseUrl
    || (isAnthropicFormat(settings) ? 'http://8.219.164.50' : 'https://api.openai.com/v1');
}

function shouldUseCorsProxy(settings: AppSettings, baseUrl: string) {
  const isLocal = baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1');
  if (isLocal || baseUrl.includes(CORS_PROXY_BASE)) return false;
  if (settings.useCorsProxy === true) return true;
  return !isLocal;
}

export function buildApiUrl(settings: AppSettings) {
  const baseUrl = getBaseUrl(settings);
  const useProxy = shouldUseCorsProxy(settings, baseUrl);
  return {
    baseUrl,
    useProxy,
    messagesUrl: `${baseUrl}/messages`,
    completionsUrl: `${baseUrl}/chat/completions`,
    proxyPrefix: useProxy ? CORS_PROXY_BASE : '',
    finalMessagesUrl: useProxy
      ? `${CORS_PROXY_BASE}${encodeURIComponent(`${baseUrl}/messages`)}`
      : `${baseUrl}/messages`,
    finalCompletionsUrl: useProxy
      ? `${CORS_PROXY_BASE}${encodeURIComponent(`${baseUrl}/chat/completions`)}`
      : `${baseUrl}/chat/completions`,
  };
}

export function buildHeaders(settings: AppSettings) {
  const isAnthropic = isAnthropicFormat(settings);
  return {
    'Content-Type': 'application/json',
    ...(isAnthropic
      ? { 'x-api-key': settings.aiApiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { Authorization: `Bearer ${settings.aiApiKey}` }),
  };
}

export function buildRequestBody(
  settings: AppSettings,
  prompt: string,
  maxTokens: number
) {
  const isAnthropic = isAnthropicFormat(settings);
  if (isAnthropic) {
    return { system: '你是一个精确的考试错题分析助手。', model: settings.aiModel, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
  }
  return { model: settings.aiModel, max_tokens: maxTokens, messages: [{ role: 'system', content: '你是一个精确的考试错题分析助手。' }, { role: 'user', content: prompt }] };
}

/**
 * 通用 AI 调用函数
 * 统一处理 Anthropic / OpenAI 格式，避免各处重复构造请求
 */
export async function callAI(
  settings: AppSettings,
  prompt: string,
  maxTokens: number = 4096
): Promise<string> {
  const url = buildApiUrl(settings);
  const headers = buildHeaders(settings);
  const isAnthropic = isAnthropicFormat(settings);
  const targetUrl = isAnthropic ? url.finalMessagesUrl : url.finalCompletionsUrl;
  const body = buildRequestBody(settings, prompt, maxTokens);

  const response = await fetch(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  return isAnthropic
    ? (data.content?.[0]?.text || '')
    : (data.choices?.[0]?.message?.content || '');
}

/**
 * 多轮对话 AI 调用
 * 支持传入完整消息历史（system + user/assistant 交替）
 */
export async function callAIWithMessages(
  settings: AppSettings,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  maxTokens: number = 2048
): Promise<string> {
  const url = buildApiUrl(settings);
  const headers = buildHeaders(settings);
  const isAnthropic = isAnthropicFormat(settings);
  const targetUrl = isAnthropic ? url.finalMessagesUrl : url.finalCompletionsUrl;

  const body = isAnthropic
    ? {
        system: '你是一个专业的考试题目解析老师。',
        model: settings.aiModel || 'claude-sonnet-4-20250514',
        max_tokens: maxTokens,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }
    : {
        model: settings.aiModel || 'gpt-4o',
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: '你是一个专业的考试题目解析老师。' },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      };

  const response = await fetch(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  return isAnthropic
    ? (data.content?.[0]?.text || '')
    : (data.choices?.[0]?.message?.content || '');
}

const buildErrorAnalysisPrompt = (error: AiError, config: { subjects: string[]; tags: string[]; showKnowledge: boolean; showRelated: boolean }) => {
  let prompt = `分析以下错题：\n\n`;

  if (config.subjects.length > 0) {
    prompt += `涉及学科：${config.subjects.join(', ')}\n`;
  }

  if (config.tags.length > 0) {
    prompt += `相关标签：${config.tags.join(', ')}\n`;
  }

  prompt += `\n题目信息：\n`;
  prompt += `- 错误类型：${error.errorType === 'concept' ? '概念理解错误' : error.errorType === 'calculation' ? '计算错误' : '其他错误'}\n`;
  prompt += `- 题目内容：${error.question}\n`;
  prompt += `- 正确答案：${error.correctAnswer}\n`;
  prompt += `- 学生答案：${error.userAnswer}\n`;
  prompt += `- 解析：${error.explanation || '无'}\n`;
  prompt += `- 发生时间：${new Date(error.createdAt).toLocaleDateString()}\n\n`;

  prompt += `请按以下格式返回 JSON：\n`;
  prompt += `{\n`;
  prompt += `  "analysis": "深度错误原因分析",\n`;

  if (config.showKnowledge) {
    prompt += `  "knowledgePoints": [\n`;
    prompt += `    {\n`;
    prompt += `      "name": "知识点名称",\n`;
    prompt += `      "importance": "核心/重点/一般",\n`;
    prompt += `      "connection": "与错题的关联说明"\n`;
    prompt += `    }\n`;
    prompt += `  ],\n`;
  }

  prompt += `  "suggestions": [\n`;
  prompt += `    {\n`;
  prompt += `      "type": "review/practice/summary",\n`;
  prompt += `      "content": "建议内容"\n`;
  prompt += `    }\n`;
  prompt += `  ]\n`;

  if (config.showRelated) {
    prompt += `  "relatedQuestions": [\n`;
    prompt += `    {\n`;
    prompt += `      "question": "相关题目",\n`;
    prompt += `      "similarity": 0.85,\n`;
    prompt += `      "reason": "相似原因"\n`;
    prompt += `    }\n`;
    prompt += `  ]\n`;
  }

  prompt += `}`;

  return prompt;
};

export async function analyzeError(error: AiError, settings: AppSettings, config: { subjects: string[]; tags: string[]; showKnowledge: boolean; showRelated: boolean }) {
  const baseUrl = getBaseUrl(settings);
  const { finalMessagesUrl, finalCompletionsUrl, proxyPrefix } = buildApiUrl(settings);
  const headers = buildHeaders(settings);
  const body = buildRequestBody(settings, buildErrorAnalysisPrompt(error, config), 4096);
  const isAnthropic = isAnthropicFormat(settings);

  const targetUrl = isAnthropic ? finalMessagesUrl : finalCompletionsUrl;

  const response = await fetch(`${proxyPrefix}${targetUrl}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI request failed: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  return isAnthropic ? data.content[0].text : data.choices[0].message.content;
}

export function parseAiResponse(response: string) {
  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { analysis: response };
    }
    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error('Failed to parse AI response:', error);
    return { analysis: response };
  }
}

export async function testConnection(settings: AppSettings) {
  const baseUrl = getBaseUrl(settings);
  const { finalMessagesUrl, finalCompletionsUrl, proxyPrefix } = buildApiUrl(settings);
  const headers = buildHeaders(settings);
  const isAnthropic = isAnthropicFormat(settings);
  const targetUrl = isAnthropic ? finalMessagesUrl : finalCompletionsUrl;
  const testBody = buildRequestBody(settings, 'Hello', 10);

  try {
    const response = await fetch(`${proxyPrefix}${targetUrl}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(testBody),
    });
    return response.ok;
  } catch (error) {
    console.error('Connection test failed:', error);
    return false;
  }
}

export async function callWithRetry(
  fn: () => Promise<any>,
  retries: number = 2,
  delay: number = 1000
): Promise<any> {
  try {
    return await fn();
  } catch (error) {
    if (retries > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return callWithRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

export async function analyzeErrorWithCache(
  error: AiError,
  settings: AppSettings,
  config: { subjects: string[]; tags: string[]; showKnowledge: boolean; showRelated: boolean }
) {
  return callWithRetry(() => analyzeError(error, settings, config));
}

export async function callWithTimeout(
  fn: () => Promise<any>,
  timeout: number = 30000
): Promise<any> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const result = await fn();
    clearTimeout(timeoutId);
    return result;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

export function createTimeoutError(operation: string, timeout: number): Error {
  return new Error(`Operation ${operation} timed out after ${timeout}ms`);
}

export function withErrorHandling(fn: () => Promise<any>, operation: string): Promise<any> {
  return callWithTimeout(fn).catch(error => {
    if (error.name === 'AbortError') {
      throw createTimeoutError(operation, 30000);
    }
    throw error;
  });
}

export async function handleApiError(error: any): Promise<string> {
  if (error instanceof Error) {
    if (error.message.includes('Failed to fetch')) {
      return '网络请求失败，请检查网络连接';
    }
    if (error.message.includes('timeout')) {
      return '请求超时，请稍后重试';
    }
    return error.message;
  }
  return '发生未知错误';
}

export async function generateAiSummary(
  settings: AppSettings,
  data: {
    startDate: number;
    endDate: number;
    totalStudyTime: number;
    completedItems: number;
    newErrors: number;
    resolvedErrors: number;
    subjectStats: Array<{ subject: string; time: number; completed: number }>;
    aiInteractions: Array<{ question: string; answer: string; timestamp: number }>;
  },
  previousSummary?: AiSummary
): Promise<string> {
  const startDateStr = new Date(data.startDate).toLocaleDateString('zh-CN');
  const endDateStr = new Date(data.endDate).toLocaleDateString('zh-CN');

  const subjectStatsStr = data.subjectStats
    .map(s => `- ${s.subject}: 学习时间 ${Math.round(s.time / 60)} 分钟, 完成 ${s.completed} 项`)
    .join('\n');

  const recentInteractionsStr = data.aiInteractions
    .slice(-5)
    .map(i => `- 问题: ${i.question}\n  回答: ${i.answer.substring(0, 100)}...`)
    .join('\n');

  let prompt = '';
  if (previousSummary) {
    prompt = `基于以下历史周报和本周数据，生成一份更新的周报总结：

历史周报：
${previousSummary.content}

本周数据 (${startDateStr} - ${endDateStr}):
- 总学习时间: ${Math.round(data.totalStudyTime / 60)} 分钟
- 完成项目: ${data.completedItems} 项
- 新增错题: ${data.newErrors} 道
- 已解决错题: ${data.resolvedErrors} 道
- 学科统计:
${subjectStatsStr}
- 最近 AI 交互:
${recentInteractionsStr}

请生成一份简洁的周报总结，突出进步和需要改进的地方：`;
  } else {
    prompt = `基于以下数据生成一份本周学习周报总结：

数据 (${startDateStr} - ${endDateStr}):
- 总学习时间: ${Math.round(data.totalStudyTime / 60)} 分钟
- 完成项目: ${data.completedItems} 项
- 新增错题: ${data.newErrors} 道
- 已解决错题: ${data.resolvedErrors} 道
- 学科统计:
${subjectStatsStr}
- 最近 AI 交互:
${recentInteractionsStr}

请生成一份简洁的周报总结，包含学习成果、薄弱环节和改进建议：`;
  }

  return callAI(settings, prompt);
}

// ==================== AI 资料总结 ====================

export interface AiSummaryResult {
  summary: string;
  keyPoints: string[];
  knowledgeCards: { concept: string; explanation: string; example?: string }[];
  mermaidCode: string;
}

export async function summarizeWithAI(
  content: string,
  settings: AppSettings,
  title?: string
): Promise<AiSummaryResult> {
  const prompt = `请对以下学习资料进行总结：
${title ? `标题：${title}` : ''}
${content}

请返回 JSON 格式：
{
  "summary": "200字以内的核心摘要",
  "keyPoints": ["要点1", "要点2", "要点3"],
  "knowledgeCards": [
    { "concept": "概念名", "explanation": "解释", "example": "示例（可选）" }
  ],
  "mermaidCode": "graph LR\\n  A[概念1] --> B[概念2]"
}`;
  const response = await callAI(settings, prompt, 2048);
  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        summary: parsed.summary || response,
        keyPoints: parsed.keyPoints || [],
        knowledgeCards: Array.isArray(parsed.knowledgeCards)
          ? parsed.knowledgeCards.map((c: { concept?: string; explanation?: string; example?: string }) => ({
              concept: c.concept || '',
              explanation: c.explanation || '',
              ...(c.example ? { example: c.example } : {}),
            }))
          : [],
        mermaidCode: parsed.mermaidCode || '',
      };
    }
  } catch { /* fallback below */ }
  return { summary: response, keyPoints: [], knowledgeCards: [], mermaidCode: '' };
}

// ==================== 错题总结成笔记 ====================

export interface WrongNoteInput {
  question: string;
  userAnswer: string;
  correctAnswer: string;
  explanation?: string;
  subject: string;
}

export async function summarizeWrongNotes(
  notes: WrongNoteInput[],
  settings: AppSettings
): Promise<{ title: string; blocks: object[] }> {
  const notesText = notes.map((n, i) =>
    `${i + 1}. 题目：${n.question}\n   你的答案：${n.userAnswer}\n   正确答案：${n.correctAnswer}\n   ${n.explanation ? `解析：${n.explanation}` : ''}`
  ).join('\n\n');

  const prompt = `请将以下错题整理为一份结构化学习笔记：

${notesText}

要求：
1. 生成一个简洁的标题
2. 按知识点分类归纳
3. 指出常见错误模式
4. 给出复习建议

请返回 JSON 格式（使用 BlockNote 编辑器格式）：
{
  "title": "错题总结标题",
  "blocks": [
    { "type": "heading", "props": { "level": 1 }, "content": [{ "type": "text", "text": "标题", "styles": {} }] },
    { "type": "paragraph", "content": [{ "type": "text", "text": "内容", "styles": {} }] },
    { "type": "bulletListItem", "content": [{ "type": "text", "text": "要点", "styles": {} }] }
  ]
}`;

  const response = await callAI(settings, prompt, 4096);
  try {
    const jsonMatch = response.match(/\{[\s\S]*"blocks"[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
  } catch { /* fallback below */ }

  return {
    title: `错题总结 (${new Date().toLocaleDateString()})`,
    blocks: [{ type: 'paragraph', content: [{ type: 'text', text: response, styles: {} }] }],
  };
}

// ==================== AI 出题 ====================

export async function generatePracticeQuestions(
  context: string,
  settings: AppSettings,
  topic?: string,
  count: number = 5
): Promise<PracticeQuestion[]> {
  const prompt = `基于以下教材内容，生成 ${count} 道考研练习题${topic ? `（主题：${topic}）` : ''}：

${context}

要求：
1. 题型为单选题
2. 难度适中，贴近考研真题风格
3. 每题 4 个选项
4. 提供正确答案和解析

请返回 JSON 数组格式：
[
  {
    "question": "题目内容",
    "options": ["A. 选项1", "B. 选项2", "C. 选项3", "D. 选项4"],
    "answer": "A",
    "explanation": "解析内容",
    "difficulty": "medium"
  }
]`;

  const response = await callAI(settings, prompt, 4096);
  try {
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{
        question: string; options: string[]; answer: string; explanation: string; difficulty?: string;
      }>;
      return parsed.map((q, idx) => ({
        id: `ai-${Date.now()}-${idx}`,
        type: 'choice' as const,
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation,
        source: 'ai' as const,
        subject: 'general',
        difficulty: (q.difficulty as PracticeQuestion['difficulty']) || 'medium',
      }));
    }
  } catch { /* fallback below */ }
  return [];
}
