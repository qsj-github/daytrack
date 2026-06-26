// AI 服务层 — 后端编排模式
// BYOK 逻辑已移除，所有 AI 调用通过后端 /api/rag/* 端点处理
import { type AppSettings, type AiError, type AiSummary, type PracticeQuestion } from '../types';

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.PROD
  ? (() => { throw new Error('[DayTrack] VITE_API_URL 未配置，生产环境必须设置此变量'); })()
  : 'http://localhost:3001');

/** 从 localStorage 获取 JWT token */
function getToken(): string | null {
  try {
    const stored = localStorage.getItem('daytrack-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.state?.token || null;
    }
  } catch {
    // localStorage 不可用或格式异常时返回 null
  }
  return null;
}

/** 调用后端 /api/rag/chat（非流式），将 prompt 作为 query 传入 */
async function callBackendChat(
  query: string,
  history?: Array<{ role: 'user' | 'assistant'; content: string }>,
): Promise<string> {
  const token = getToken();
  const response = await fetch(`${API_BASE}/api/rag/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, history: history || [], stream: false }),
  });

  if (response.status === 429) {
    const data = await response.json();
    throw new Error(data.error || '额度已用尽');
  }

  if (!response.ok) {
    throw new Error(`AI 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.answer || '';
}

/**
 * 通用 AI 调用函数
 * 改为调用后端 /api/rag/chat（非流式），忽略 settings 参数中的 BYOK 字段
 */
export async function callAI(
  _settings: AppSettings,
  prompt: string,
  _maxTokens: number = 4096,
): Promise<string> {
  return callBackendChat(prompt);
}

/**
 * 多轮对话 AI 调用
 * 改为调用后端 /api/rag/chat（非流式）
 * 将最后一条消息作为 query，其余作为 history
 */
export async function callAIWithMessages(
  _settings: AppSettings,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  _maxTokens: number = 2048,
): Promise<string> {
  if (messages.length === 0) return '';
  const history = messages.slice(0, -1);
  const lastMessage = messages[messages.length - 1];
  return callBackendChat(lastMessage.content, history);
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

/** 错题分析 — 改为调用后端 /api/rag/chat */
export async function analyzeError(error: AiError, settings: AppSettings, config: { subjects: string[]; tags: string[]; showKnowledge: boolean; showRelated: boolean }) {
  const prompt = buildErrorAnalysisPrompt(error, config);
  return callAI(settings, prompt, 4096);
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

/** AI 周报总结 — 改为调用后端 /api/rag/chat */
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
  previousSummary?: AiSummary,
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

/** AI 资料总结 — 改为调用后端 /api/rag/chat */
export async function summarizeWithAI(
  content: string,
  settings: AppSettings,
  title?: string,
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

/** 错题总结成笔记 — 改为调用后端 /api/rag/chat */
export async function summarizeWrongNotes(
  notes: WrongNoteInput[],
  settings: AppSettings,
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

/** AI 出题 — 改为调用后端 /api/rag/questions */
export async function generatePracticeQuestions(
  context: string,
  _settings: AppSettings,
  topic?: string,
  count: number = 5,
): Promise<PracticeQuestion[]> {
  const token = getToken();
  const response = await fetch(`${API_BASE}/api/rag/questions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ topic: topic || context, count, stream: false }),
  });

  if (response.status === 429) {
    const data = await response.json();
    throw new Error(data.error || '额度已用尽');
  }

  if (!response.ok) {
    throw new Error(`AI 请求失败: ${response.status}`);
  }

  const data = await response.json();
  const questions = data.questions || [];
  return questions.map((q: { text: string; options: string[]; answer: string; explanation: string; difficulty?: string }, idx: number) => ({
    id: `ai-${Date.now()}-${idx}`,
    type: 'choice' as const,
    question: q.text,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
    source: 'ai' as const,
    subject: 'general',
    difficulty: (q.difficulty as PracticeQuestion['difficulty']) || 'medium',
  }));
}
