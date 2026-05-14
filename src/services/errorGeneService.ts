import { callAI } from './ai';
import type { AppSettings, ErrorGeneCategory, ErrorGeneTag, PracticeQuestion, PracticeRecord, WeaknessPlan } from '../types';

interface ErrorGeneAnalysisResult {
  genes: Array<{
    category: ErrorGeneCategory;
    knowledgePoint: string;
    reason: string;
    confidence: number;
    suggestion: string;
  }>;
  weakPlan: {
    learningMaterial: string;
    practiceStrategy: string;
  };
}

function buildAnalysisPrompt(record: PracticeRecord, question: PracticeQuestion | undefined): string {
  return `你是一位经验丰富的考研辅导老师，请对以下错题进行"错误基因诊断"。

## 题目信息
- 学科：${record.subject}
- 章节：${record.chapter || '未知'}
- 题目：${question?.question || `题目 ID: ${record.questionId}`}
${question?.options ? `- 选项：${question.options.join(' | ')}` : ''}
- 正确答案：${record.correctAnswer}
- 学生答案：${record.userAnswer}
- 题目解析：${question?.explanation || '无'}
- 做错次数：${record.reviewedCount + 1}

## 错误基因分类说明
"错误基因"不是简单的知识点标签，而是"为什么会错"的根本原因。同一个知识点可能对应多种错误基因：

1. concept-forgotten（概念遗忘）：定义、定理、公式没记住
2. concept-misunderstood（概念误解）：对概念的理解有偏差
3. application-failure（应用困难）：知道概念但不会应用到具体题目
4. confusion（知识混淆）：与该知识点相似的另一个知识点搞混了
5. misreading（审题不清）：题目读得不仔细，漏掉了关键条件
6. careless（粗心大意）：答题时粗心，比如看错选项、写错字母
7. calculation（计算失误）：思路正确但计算过程出错
8. method（方法不当）：解题方向选择错误
9. time-pressure（时间压力）：时间不够导致的错误
10. logic-gap（逻辑跳跃）：推理过程不完整，中间有跳跃

## 分析要求
请严格按以下 JSON 格式返回（不要包含 \`\`\`json 标记）：
{
  "genes": [
    {
      "category": "concept-forgotten",
      "knowledgePoint": "具体知识点名称，如'对立统一规律'",
      "reason": "50字以内的错误原因描述",
      "confidence": 0.85,
      "suggestion": "针对这个错误基因的具体补弱建议"
    }
  ],
  "weakPlan": {
    "learningMaterial": "推荐学习的内容和方向",
    "practiceStrategy": "练习策略建议"
  }
}

注意：genes 数组可以有 1~3 个条目，按置信度从高到低排列。如果一道题有多个错误原因，全部列出。`;
}

function extractJsonFromResponse(text: string): Record<string, unknown> | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function analyzeErrorGenes(
  record: PracticeRecord,
  question: PracticeQuestion | undefined,
  settings: AppSettings,
): Promise<ErrorGeneAnalysisResult | null> {
  const prompt = buildAnalysisPrompt(record, question);

  try {
    const response = await callAI(settings, prompt, 2048);
    const parsed = extractJsonFromResponse(response);
    if (!parsed) return null;

    const rawGenes = Array.isArray(parsed.genes) ? parsed.genes : [];
    const genes = rawGenes.map((g: Record<string, unknown>) => ({
      category: g.category as ErrorGeneCategory,
      knowledgePoint: String(g.knowledgePoint || ''),
      reason: String(g.reason || ''),
      confidence: Number(g.confidence) || 0.5,
      suggestion: String(g.suggestion || ''),
    }));

    const rawPlan = (parsed.weakPlan as Record<string, string>) || {};
    const weakPlan = {
      learningMaterial: String(rawPlan.learningMaterial || ''),
      practiceStrategy: String(rawPlan.practiceStrategy || ''),
    };

    return { genes, weakPlan };
  } catch {
    return null;
  }
}

export function createErrorGeneTags(
  result: ErrorGeneAnalysisResult,
  recordId: string,
): ErrorGeneTag[] {
  return result.genes.map((g, i) => ({
    id: `${recordId}-gene-${i}`,
    recordId,
    category: g.category,
    knowledgePoint: g.knowledgePoint,
    reason: g.reason,
    confidence: g.confidence,
    suggestion: g.suggestion,
    createdAt: Date.now(),
  }));
}

export function createWeaknessPlan(
  result: ErrorGeneAnalysisResult,
  record: PracticeRecord,
  userId: string,
): WeaknessPlan[] {
  return result.genes.map((g) => ({
    id: `${record.subject}-${g.knowledgePoint}-${g.category}`.replace(/\s+/g, '-').toLowerCase(),
    userId,
    subject: record.subject,
    knowledgePoint: g.knowledgePoint,
    errorCategory: g.category,
    phase: 'detected',
    mastery: 0,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds: [record.id],
    practiceCount: 0,
    correctCount: 0,
    detectedAt: Date.now(),
    lastPracticedAt: Date.now(),
    nextReviewAt: Date.now() + 24 * 60 * 60 * 1000,
    learningMaterial: result.weakPlan.learningMaterial,
    practiceStrategy: result.weakPlan.practiceStrategy,
  }));
}
