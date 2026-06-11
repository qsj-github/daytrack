import { type AppSettings } from '../types';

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

function buildApiUrl(settings: AppSettings) {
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

function buildHeaders(settings: AppSettings) {
  const isAnthropic = isAnthropicFormat(settings);
  return {
    'Content-Type': 'application/json',
    ...(isAnthropic
      ? { 'x-api-key': settings.aiApiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { Authorization: `Bearer ${settings.aiApiKey}` }),
  };
}

function buildRequestBody(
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
 * 从 AI 响应文本中提取第一个 JSON 对象或数组。
 * 支持被 ```json ... ``` 包裹的情况。
 * 解析失败返回 null。
 */
export function extractJsonFromResponse(text: string): Record<string, unknown> | null {
  // 先尝试提取 ```json ... ``` 代码块
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : text;
  const jsonMatch = candidate.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * 解析 AI 响应，失败时返回 { analysis: 原始文本 } 兜底。
 * 适用于期望返回单个 JSON 对象的场景。
 */
export function parseAiResponse(response: string) {
  const parsed = extractJsonFromResponse(response);
  if (parsed) return parsed;
  return { analysis: response };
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
