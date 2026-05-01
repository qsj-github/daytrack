import { type AppSettings, type PracticeQuestion } from '../types';

/**
 * 判断当前设置是否使用 Anthropic API 格式（/messages 端点 + x-api-key 认证）
 * Claude 官方 + 自定义 Anthropic 兼容网关均返回 true
 */
export function isAnthropicFormat(settings: AppSettings): boolean {
  if (settings.aiProvider === 'claude') return true;
  if (settings.aiProvider === 'custom' && settings.aiCustomFormat === 'anthropic') return true;
  return false;
}

/**
 * 标准化 API Base URL：清理空格、补全 /v1 路径前缀
 * 大多数 AI 网关（OpenAI / Anthropic / DeepSeek / nextapi 等）都使用 /v1 路径
 */
export function normalizeApiUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  // 如果 URL 已经有版本路径（如 /v1、/v2 等），直接返回
  if (/\/v\d+(\/|$)/.test(trimmed)) return trimmed;
  return `${trimmed}/v1`;
}

export function getBaseUrl(settings: AppSettings): string {
  switch (settings.aiProvider) {
    case 'claude':
      return 'https://api.anthropic.com/v1';
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'custom':
      return normalizeApiUrl(settings.aiCustomBaseUrl || '');
    default:
      return 'https://api.anthropic.com/v1';
  }
}

function getProxiedUrl(url: string, corsProxyUrl?: string): string {
  if (!corsProxyUrl) return url;
  return `${corsProxyUrl}${encodeURIComponent(url)}`;
}

export interface AISummarizeResult {
  summary: string;
  keyPoints: string[];
  knowledgeCards: { concept: string; explanation: string; example?: string }[];
  mermaidCode: string;
}

export async function summarizeWithAI(
  content: string,
  settings: AppSettings,
  title: string
): Promise<AISummarizeResult> {
  const baseUrl = getBaseUrl(settings);

  if (isAnthropicFormat(settings)) {
    return summarizeWithClaude(settings.aiApiKey, baseUrl, settings.aiModel, title, content, settings.corsProxyUrl);
  } else {
    return summarizeWithOpenAI(settings.aiApiKey, baseUrl, settings.aiModel, title, content, settings.corsProxyUrl);
  }
}

async function summarizeWithClaude(
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  title: string,
  content: string,
  corsProxyUrl?: string
): Promise<AISummarizeResult> {
  const prompt = buildPrompt(content, title);
  const url = getProxiedUrl(`${baseUrl}/messages`, corsProxyUrl);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: model || 'claude-sonnet-4-20250514',
      max_tokens: 8192,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${error}`);
  }

  const data = await response.json();
  const text = data.content?.[0]?.text || '';

  return parseAIResponse(text);
}

async function summarizeWithOpenAI(
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  title: string,
  content: string,
  corsProxyUrl?: string
): Promise<AISummarizeResult> {
  const prompt = buildPrompt(content, title);
  const url = getProxiedUrl(`${baseUrl}/chat/completions`, corsProxyUrl);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || 'gpt-4o',
      max_tokens: 8192,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${error}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content || '';

  return parseAIResponse(text);
}

function buildPrompt(content: string, title: string): string {
  const truncated = content.slice(0, 20000);
  return `你是一位专业的考研辅导老师。请仔细阅读以下学习资料内容，从考研备考的角度进行深入分析，生成高质量的学习笔记。

教材标题: ${title}

教材内容（内容按页分隔，"--- 第 X 页 ---" 标记了分页位置）:
${truncated}

请以 JSON 格式返回，严格按照以下结构：

{
  "summary": "300字以内的中文核心摘要，概括本节内容的中心思想，说明在考研中的重要性",
  "keyPoints": [
    "考点1：...（用一句话概括核心概念）",
    "考点2：...",
    "考点3：..."
  ],
  "knowledgeCards": [
    {
      "concept": "概念名称",
      "explanation": "详细解释，包括定义、特点、用途等，100字左右",
      "example": "考研常见的考查方式或典型例题（可选，有则必填）"
    }
  ],
  "mermaidCode": "mindmap 格式的脑图代码，用中文，格式示例：mindmap\\n  root((主题))\\n    分支1\\n      要点1\\n      要点2\\n    分支2\\n      要点1"
}

要求：
1. summary 必须概括本节内容，并指出在考研中的重要程度
2. keyPoints 每条以"考点"开头，突出考试常考方向
3. knowledgeCards 覆盖教材中的所有重要概念，概念之间要有逻辑递进关系
4. mermaidCode 必须是一个完整、层次清晰的脑图，不要省略
5. 只返回 JSON，不要其他内容。`;
}

function parseAIResponse(text: string): AISummarizeResult {
  try {
    const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) || text.match(/(\{[\s\S]*\})/);
    const jsonStr = jsonMatch ? jsonMatch[1].trim() : text;
    const parsed = JSON.parse(jsonStr);

    return {
      summary: parsed.summary || '',
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
      knowledgeCards: Array.isArray(parsed.knowledgeCards) ? parsed.knowledgeCards : [],
      mermaidCode: parsed.mermaidCode || '',
    };
  } catch {
    return {
      summary: text.slice(0, 200),
      keyPoints: [],
      knowledgeCards: [],
      mermaidCode: '',
    };
  }
}

// ==================== 练习题生成 ====================

export async function generatePracticeQuestions(
  content: string,
  settings: AppSettings,
  title: string,
  count: number = 5
): Promise<PracticeQuestion[]> {
  const baseUrl = getBaseUrl(settings);

  if (isAnthropicFormat(settings)) {
    return generateQuestionsWithClaude(settings.aiApiKey, baseUrl, settings.aiModel, title, content, count, settings.corsProxyUrl);
  } else {
    return generateQuestionsWithOpenAI(settings.aiApiKey, baseUrl, settings.aiModel, title, content, count, settings.corsProxyUrl);
  }
}

async function generateQuestionsWithClaude(
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  title: string,
  content: string,
  count: number,
  corsProxyUrl?: string
): Promise<PracticeQuestion[]> {
  const prompt = buildQuestionPrompt(content, title, count);
  const url = getProxiedUrl(`${baseUrl}/messages`, corsProxyUrl);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: model || 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${error}`);
  }

  const data = await response.json();
  const text = data.content?.[0]?.text || '';

  return parseQuestionsResponse(text);
}

async function generateQuestionsWithOpenAI(
  apiKey: string,
  baseUrl: string,
  model: string | undefined,
  title: string,
  content: string,
  count: number,
  corsProxyUrl?: string
): Promise<PracticeQuestion[]> {
  const prompt = buildQuestionPrompt(content, title, count);
  const url = getProxiedUrl(`${baseUrl}/chat/completions`, corsProxyUrl);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || 'gpt-4o',
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`AI 请求失败: ${response.status} ${error}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content || '';

  return parseQuestionsResponse(text);
}

function buildQuestionPrompt(content: string, title: string, count: number): string {
  const truncated = content.slice(0, 15000);
  return `你是一个学习助手。请根据以下学习资料生成 ${count} 道练习题，帮助用户巩固知识。

资料标题: ${title}

内容:
${truncated}

请以 JSON 格式返回，字段说明：
{
  "questions": [
    {
      "type": "choice",
      "question": "题目描述",
      "options": ["A. 选项1", "B. 选项2", "C. 选项3", "D. 选项4"],
      "answer": "A",
      "explanation": "答案解析"
    },
    {
      "type": "fill-blank",
      "question": "填空题描述，用 ____ 表示空格",
      "answer": "填空答案",
      "explanation": "答案解析"
    },
    {
      "type": "short-answer",
      "question": "简答题描述",
      "answer": "参考答案",
      "explanation": "评分要点说明"
    }
  ]
}

要求：
1. 选择题至少 2 道，填空题至少 1 道，简答题至少 1 道
2. 题目应覆盖资料的核心知识点
3. 难度适中，适合学习者自测
4. 每道题必须有答案和解析
5. 只返回 JSON，不要其他内容。`;
}

function parseQuestionsResponse(text: string): PracticeQuestion[] {
  try {
    const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) || text.match(/(\{[\s\S]*\})/);
    const jsonStr = jsonMatch ? jsonMatch[1].trim() : text;
    const parsed = JSON.parse(jsonStr);

    if (Array.isArray(parsed.questions)) {
      return parsed.questions.map((q: Record<string, unknown>, idx: number) => ({
        id: `q-${Date.now()}-${idx}`,
        type: q.type || 'short-answer',
        question: q.question || '',
        options: Array.isArray(q.options) ? q.options : undefined,
        answer: q.answer || '',
        explanation: q.explanation || '',
      }));
    }
    return [];
  } catch {
    return [];
  }
}
