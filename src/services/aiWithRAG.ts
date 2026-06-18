import { callAI } from './ai';
import { ragService } from './rag';
import type { AppSettings, PracticeQuestion } from '../types';

export async function generateQuestionsWithRAG(
  topic: string,
  settings: AppSettings,
  subject?: string,
  count: number = 5
): Promise<PracticeQuestion[]> {
  let context = '';
  try {
    const ragContext = await ragService.retrieveContext(topic, subject);
    context = ragContext.combined;
  } catch (error) {
    console.warn('RAG 检索失败，使用空上下文:', error);
  }

  const prompt = `基于以下教材内容，生成 ${count} 道考研练习题（主题：${topic}）：

${context || '无特定教材内容，请根据考研大纲生成'}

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
        id: `ai-rag-${Date.now()}-${idx}`,
        type: 'choice' as const,
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation,
        source: 'ai' as const,
        subject: subject || 'general',
        difficulty: (q.difficulty as PracticeQuestion['difficulty']) || 'medium',
      }));
    }
  } catch { /* fallback */ }
  return [];
}

export async function generateHintsWithRAG(
  question: PracticeQuestion,
  settings: AppSettings,
  hintLevel: number = 1
): Promise<string> {
  let knowledgeContext = '';
  try {
    const results = await ragService.search(question.question, {
      collection: 'knowledge',
      topK: 3,
      filter: question.subject ? { subject: question.subject } : undefined,
    });
    knowledgeContext = results.map(r => r.text).join('\n');
  } catch (error) {
    console.warn('RAG 检索失败:', error);
  }

  const hintPrompts: Record<number, string> = {
    1: '给出一个方向性的提示，不要直接揭示答案。',
    2: '给出相关的知识点提示，帮助理解题目考察内容。',
    3: '给出解题思路，但不要直接给出答案。',
  };

  const prompt = `题目：${question.question}
${question.options ? `选项：${question.options.join(' | ')}` : ''}

相关知识点：
${knowledgeContext || '无特定知识点'}

请${hintPrompts[hintLevel] || hintPrompts[1]}
50字以内，用中文。`;

  return callAI(settings, prompt, 256);
}

export async function answerKnowledgeQuestion(
  userQuery: string,
  settings: AppSettings,
  subject?: string
): Promise<{ answer: string; sources: string[] }> {
  let context = '';
  let sources: string[] = [];

  try {
    const ragContext = await ragService.retrieveContext(userQuery, subject);
    context = ragContext.combined;
    sources = ragContext.textbook.slice(0, 3);
  } catch (error) {
    console.warn('RAG 检索失败:', error);
  }

  const prompt = `你是一个计算机考研辅导老师。请根据以下教材内容回答用户问题。

用户问题：${userQuery}

${context ? `相关教材内容：\n${context}` : '无特定教材内容，请根据你的知识回答'}

请用简洁明了的语言回答，并在回答末尾标注引用来源（如果有）。100-300字，用中文。`;

  const answer = await callAI(settings, prompt, 1024);
  return { answer, sources };
}
