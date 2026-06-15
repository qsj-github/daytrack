import type { PracticeQuestion, QuestionSource, ContentBlock } from '../../types';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS, EXAM_YEARS } from './subjectsConfig';

let textbookCache: Map<string, PracticeQuestion[]> = new Map();
let examCache: Map<string, PracticeQuestion[]> = new Map();
let chapterCache: Map<string, Set<string>> = new Map();
let initPromise: Promise<void> | null = null;
let examPromise: Promise<void> | null = null;

// ──────────────────── 数据清洗 ────────────────────

/** difficulty 数字 → 字符串 */
function normalizeDifficulty(d: unknown): 'easy' | 'medium' | 'hard' {
  if (typeof d === 'string') return d as 'easy' | 'medium' | 'hard';
  if (typeof d === 'number') {
    if (d <= 2) return 'easy';
    if (d <= 3) return 'medium';
    return 'hard';
  }
  return 'medium';
}

/**
 * 清洗题目/解析文本中的 OCR 伪影和原始 HTML 标签。
 * 保留 <img> 标签（后续由 parseRawContentBlocks 提取为 image block），
 * 将 <br> 转换为换行，剥离其他 HTML 标签只保留文本内容。
 */
function cleanText(text: unknown): string {
  if (typeof text !== 'string') return '';
  let s = text;
  // 将 <br> / <br/> 转为换行
  s = s.replace(/<br\s*\/?>/gi, '\n');
  // 剥除排版/样式标签，保留内容；<img>/<pre>/<code>/<table> 由 parseRawContentBlocks 处理
  s = s.replace(/<\/?(?:div|p|span|font|strong|b|i|em|u|center|a|ul|ol|li|h[1-6])[^>]*>/gi, '');
  // 只移除独占一行的孤立 ( 或 （（OCR 扫描残留）
  s = s.replace(/\n\s*[（(]\s*(?=\n|$)/g, '');
  // 去除末尾多余换行
  s = s.replace(/\n+$/, '');
  return s;
}

/**
 * 从题干文本中提取嵌入的选项。
 * 适配 OCR 常见格式：A.xxx B.xxx C.xxx D.xxx（换行或空格分隔）。
 * 返回提取到的选项数组，或 null（未找到足够选项）。
 *
 * 收紧策略：只匹配文本后半段（题干末尾）出现的选项，
 * 避免误匹配题干正文中的 "A、B、C" 等描述性文字。
 */
function extractOptionsFromText(text: string): string[] | null {
  if (!text) return null;

  // 只取文本后半段来搜索选项（后 60%），减少对题干正文的误匹配
  const searchStart = Math.floor(text.length * 0.4);
  const tail = text.slice(searchStart);

  // 查找 A./B./C./D. 开头的位置（要求后面跟至少 2 个非空白字符或特定格式）
  const markerRe = /[A-D]\s*[.．]\s*\S/g;
  const matches: { idx: number }[] = [];
  for (const m of tail.matchAll(markerRe)) {
    matches.push({ idx: m.index! });
  }

  if (matches.length >= 2) {
    const optionTail = tail.slice(matches[0].idx);
    const parts = optionTail.split(/(?=[A-D]\s*[.．])/);
    const options = parts
      .map(p => p.replace(/\s+/g, ' ').trim())
      .filter(p => /^[A-D]\s*[.．]/.test(p));
    if (options.length >= 2) return options;
  }

  return null;
}

/** 标准化 answer 字段 */
function normalizeAnswer(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim();
}

/**
 * 判断一道题是否需要人工复核。
 * 选择题无答案、选择题无选项且题干中也提取不到 → needs_review。
 */
function needsReview(raw: Record<string, unknown>): boolean {
  const type = (raw.type as string) || 'choice';
  const answer = normalizeAnswer(raw.answer);

  // 选择题无答案 → 需复核
  if (type === 'choice' && !answer) return true;
  // 选择题无选项且题干中也提取不到 → 需复核
  if (type === 'choice' && (!Array.isArray(raw.options) || (raw.options as unknown[]).length === 0)) {
    const extracted = extractOptionsFromText((raw.question as string) || '');
    if (!extracted || extracted.length < 2) return true;
  }
  return false;
}

/**
 * 从原始文本中解析 LaTeX 公式（$$..$$）、<img> 标签、代码块和表格，生成 ContentBlock[]。
 * 行内公式（$..$）保留在 text 块中，由 renderMathHtml() 处理为 inline span。
 * 若文本不含任何富文本元素则返回 null（走原有纯文本渲染路径）。
 */
function parseRawContentBlocks(text: string): ContentBlock[] | null {
  if (!text) return null;
  // 快速检测——无任何富文本元素则直接跳过
  if (!text.includes('$') && !/<img\s/i.test(text) && !/<pre[\s>]/i.test(text) && !/<code[\s>]/i.test(text) && !/```/.test(text)) return null;

  const blocks: ContentBlock[] = [];
  // 多元素统一分词：$$块级公式$$ → ```代码块``` → <pre>代码</pre> → <code>行内代码</code> → <img> → <table>
  // 注意：$行内公式$ 不在此处分词，保留在 text 块中由 renderMathHtml() 处理为 inline span
  const tokenRe = /\$\$([\s\S]*?)\$\$|```(\w*)\n([\s\S]*?)```|(<pre[^>]*>[\s\S]*?<\/pre>)|(<code[^>]*>[\s\S]*?<\/code>)|(<img\s[^>]*\/?>)|(<table[^>]*>[\s\S]*?<\/table>)/gi;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    // 前面的纯文本
    if (match.index > last) {
      const t = text.slice(last, match.index).trim();
      if (t) blocks.push({ type: 'text', text: t });
    }
    if (match[1] != null) {
      // $$ block math $$
      const latex = match[1].trim();
      if (latex) blocks.push({ type: 'math', latex });
    } else if (match[3] != null) {
      // ```lang\n代码块```
      const lang = match[2] || 'plaintext';
      const code = match[3].trimEnd();
      if (code) blocks.push({ type: 'code', language: lang, code });
    } else if (match[4] != null) {
      // <pre>...</pre>
      const inner = match[4].replace(/<\/?pre[^>]*>/gi, '').trim();
      if (inner) blocks.push({ type: 'code', language: 'plaintext', code: inner });
    } else if (match[5] != null) {
      // <code>...</code>
      const inner = match[5].replace(/<\/?code[^>]*>/gi, '').trim();
      if (inner) blocks.push({ type: 'code', language: 'plaintext', code: inner });
    } else if (match[6] != null) {
      // <img> tag
      const srcM = match[6].match(/src=["']([^"']+)["']/);
      const altM = match[6].match(/alt=["']([^"']*)["']/);
      if (srcM) blocks.push({ type: 'image', src: srcM[1], alt: altM?.[1] || '' });
    } else if (match[7] != null) {
      // <table>...</table> — 作为文本保留，renderMathHtml 会处理
      blocks.push({ type: 'text', text: match[7] });
    }
    last = match.index + match[0].length;
  }
  // 尾部纯文本
  if (last < text.length) {
    const t = text.slice(last).trim();
    if (t) blocks.push({ type: 'text', text: t });
  }
  return blocks.length > 0 ? blocks : null;
}

/**
 * 从嵌套格式（universalExamImporter 输出）中提取字段。
 * 嵌套格式：{ content: { body, body_format, options: [{label,text}], answer, explanation }, assets: { images, tables } }
 * 扁平格式：{ question, options, answer, explanation, ... }
 */
function unwrapNestedRaw(raw: Record<string, unknown>): Record<string, unknown> {
  const content = raw.content as Record<string, unknown> | undefined;
  if (!content || typeof content.body !== 'string') return raw; // 已是扁平格式

  const assets = raw.assets as Record<string, unknown> | undefined;
  const nestedOpts = content.options as { label: string; text: string }[] | undefined;

  // 将 {label, text} 选项对象转为 "A.text" 字符串数组
  let flatOptions: string[] | undefined;
  if (Array.isArray(nestedOpts) && nestedOpts.length > 0) {
    flatOptions = nestedOpts.map(o => `${o.label}. ${o.text}`);
  }

  // 从 assets.images 构建 relatedImages（图片相对路径）
  const assetImages = assets?.images as { url: string }[] | undefined;
  const relatedImages = Array.isArray(assetImages) && assetImages.length > 0
    ? assetImages.map(img => img.url)
    : undefined;

  // 类型映射：universalExamImporter 输出的 single_choice → 前端期望的 choice
  const TYPE_MAP: Record<string, string> = { single_choice: 'choice', multi_choice: 'multi-choice' };
  const mappedType = TYPE_MAP[raw.type as string] ?? raw.type;

  return {
    ...raw, // 保留 id, subject, year, difficulty 等顶层字段
    type: mappedType,
    question: content.body,
    options: flatOptions,
    answer: content.answer,
    explanation: content.explanation,
    relatedImages,
    imageDir: undefined, // universalExamImporter 的图片路径已含在 relatedImages 中
  };
}

/**
 * 标准化一道原始题目数据：清洗 OCR 伪影，补全缺失字段。
 * 不再丢弃题目——全部保留，问题题目标记 status='needs_review'。
 */
function enrichQuestion(raw: Record<string, unknown>, source: QuestionSource, sourceLabel: string, year?: number): PracticeQuestion {
  // 自动解包嵌套格式（universalExamImporter 输出的 content/assets 结构）
  raw = unwrapNestedRaw(raw);

  const type = (raw.type as PracticeQuestion['type']) || 'choice';
  let options = raw.options as string[] | undefined;
  let questionText = cleanText(raw.question);

  // 选项为空时，尝试从题干文本中提取
  if ((!options || options.length === 0) && type === 'choice') {
    const rawQ = typeof raw.question === 'string' ? raw.question : '';
    const extracted = extractOptionsFromText(rawQ);
    if (extracted && extracted.length >= 2) {
      options = extracted;
      // 从题干中去除已提取的选项，避免题目正文重复显示选项
      const lastOpt = extracted[extracted.length - 1];
      const optStartInRaw = rawQ.lastIndexOf(lastOpt.substring(0, 4));
      if (optStartInRaw > 0) {
        questionText = cleanText(rawQ.slice(0, optStartInRaw));
      }
    }
  }

  const answer = normalizeAnswer(raw.answer);
  const markReview = needsReview(raw);

  // 题型判断优化：选择题答案含多个字母 → 自动升级为多选题
  let finalType = type;
  if (type === 'choice' && answer) {
    const multiPattern = /^[A-Z]{2,}$|^([A-Z][,，]\s*)+[A-Z]$/i;
    if (multiPattern.test(answer.trim())) {
      finalType = 'multi-choice';
    }
  }

  // Preserve contentBlocks and imageDir for rich content rendering (formulas, images, tables)
  // 若原始数据无 contentBlocks，尝试从题干文本解析 LaTeX 公式和 <img> 标签
  const rawContentBlocks = Array.isArray(raw.contentBlocks) ? raw.contentBlocks as ContentBlock[] : undefined;
  const parsedBlocks = rawContentBlocks ?? parseRawContentBlocks(questionText);
  const contentBlocks = parsedBlocks ?? undefined;
  const imageDir = typeof raw.imageDir === 'string' ? raw.imageDir : undefined;

  return {
    id: raw.id as string,
    type: finalType,
    question: questionText,
    contentBlocks,
    imageDir,
    relatedImages: Array.isArray(raw.relatedImages) ? raw.relatedImages as string[] : undefined,
    options,
    answer,
    explanation: raw.explanation != null ? cleanText(raw.explanation) : undefined,
    subject: raw.subject as string,
    chapter: raw.chapter as string | undefined,
    difficulty: normalizeDifficulty(raw.difficulty),
    source,
    sourceLabel,
    year,
    ...(markReview ? { status: 'needs_review' as const } : {}),
  };
}

// ──────────────────── 加载 ────────────────────

async function ensureTextbookLoaded(): Promise<void> {
  if (textbookCache.size > 0 && examCache.size > 0) return;

  // 并行加载教材题和真题
  const textbookPromise = (async () => {
    for (const subject of TEXTBOOK_SUBJECTS) {
      if (textbookCache.has(subject.id)) continue;
      const module = await subject.file();
      const rawQuestions = module.default as unknown as Record<string, unknown>[];
      const questions = rawQuestions.map(q => enrichQuestion(q, 'textbook', subject.name));
      textbookCache.set(subject.id, questions);

      const subjectChapters = new Set<string>();
      for (const q of questions) {
        if (q.chapter) subjectChapters.add(q.chapter);
      }
      chapterCache.set(subject.id, subjectChapters);
    }
  })();

  // 真题通过 ensureExamsLoaded 加载，避免重复
  ensureExamsLoaded();

  await Promise.all([textbookPromise, examPromise]);
}

function ensureInit(): void {
  if (textbookCache.size === 0 && initPromise === null) {
    initPromise = ensureTextbookLoaded().catch(() => {});
  }
}

/** 只加载真题数据，不阻塞教材加载 */
function ensureExamsLoaded(): void {
  if (examPromise === null) {
    examPromise = (async () => {
      for (const exam of EXAM_SUBJECTS) {
        if (examCache.has(exam.id)) continue;
        const module = await exam.file();
        const rawQuestions = module.default as unknown as Record<string, unknown>[];
        const questions = rawQuestions.map(q => enrichQuestion(q, 'exam', exam.name, exam.year));
        examCache.set(exam.id, questions);

        const reviewCount = questions.filter(q => q.status === 'needs_review').length;
        if (reviewCount > 0) {
          console.warn(`[题库] ${exam.name}: ${reviewCount}/${questions.length} 道题标记为 needs_review（缺答案或选项）`);
        }

        const examChapters = new Set<string>();
        for (const q of questions) {
          if (q.chapter) examChapters.add(q.chapter);
        }
        chapterCache.set(exam.id, examChapters);
      }
    })().catch(() => {});
  }
}

export async function initQuestionBank(): Promise<void> {
  ensureInit();
  if (initPromise) await initPromise;
}

export function getTextbookQuestions(subject: string, chapter?: string): PracticeQuestion[] {
  ensureInit();
  const questions = textbookCache.get(subject);
  if (!questions) return [];
  if (!chapter) return questions;
  return questions.filter((q) => q.chapter === chapter);
}

export function getQuestionById(id: string): PracticeQuestion | undefined {
  ensureInit();
  for (const questions of textbookCache.values()) {
    const found = questions.find(q => q.id === id);
    if (found) return found;
  }
  for (const questions of examCache.values()) {
    const found = questions.find(q => q.id === id);
    if (found) return found;
  }
  return undefined;
}

export function getExamQuestions(year: number): PracticeQuestion[] {
  ensureInit();
  const results: PracticeQuestion[] = [];
  for (const [, questions] of examCache) {
    if (questions.length > 0 && questions[0].year === year) {
      results.push(...questions);
    }
  }
  return results;
}

/** 按真题 ID 获取全部题目（如 'exam-408-2021'） */
export function getExamQuestionsById(examId: string): PracticeQuestion[] {
  ensureInit();
  return examCache.get(examId) || [];
}

/** 按需加载并返回真题完整数据（首次触发 JSON import，后续从缓存读取） */
export async function loadExamQuestionsById(examId: string): Promise<PracticeQuestion[]> {
  ensureExamsLoaded();
  if (examPromise) await examPromise;
  if (examCache.has(examId)) return examCache.get(examId)!;
  const entry = EXAM_SUBJECTS.find(e => e.id === examId);
  if (!entry) return [];
  const module = await entry.file();
  const rawQuestions = module.default as unknown as Record<string, unknown>[];
  const defaultImageDir = `/data/exams/${examId}`;
  const questions = rawQuestions.map(q => {
    const eq = enrichQuestion(q, 'exam', entry.name, entry.year);
    // 若解析出图片但无 imageDir，设置默认真题图片目录
    if (!eq.imageDir && eq.contentBlocks?.some(b => b.type === 'image')) {
      eq.imageDir = defaultImageDir;
    }
    return eq;
  });
  examCache.set(examId, questions);
  return questions;
}

/** 预加载指定真题的题目数量（异步，不阻塞渲染） */
export async function preloadExamCounts(): Promise<Record<string, number>> {
  ensureExamsLoaded();
  if (examPromise) await examPromise;
  const counts: Record<string, number> = {};
  for (const exam of EXAM_SUBJECTS) {
    counts[exam.id] = examCache.get(exam.id)?.length ?? 0;
  }
  return counts;
}

/** 获取所有真题来源列表 */
export function getExamSources(): { id: string; name: string; year: number }[] {
  return EXAM_SUBJECTS.map(e => ({ id: e.id, name: e.name, year: e.year }));
}

export function getAvailableYears(): number[] {
  return EXAM_YEARS;
}

export function getAvailableChapters(subject: string): string[] {
  ensureInit();
  if (!chapterCache) return [];
  const chapters = chapterCache.get(subject);
  return chapters ? [...chapters] : [];
}

export function getAllSubjects(): { id: string; name: string }[] {
  return [
    ...TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name })),
    ...EXAM_SUBJECTS.map((s) => ({ id: s.id, name: s.name })),
  ];
}

/** 按条件筛选题目（用于 AI 组卷等场景） */
export function filterQuestions(opts: {
  subject?: string;
  chapter?: string;
  source?: QuestionSource;
  difficulty?: 'easy' | 'medium' | 'hard';
  year?: number;
  limit?: number;
}): PracticeQuestion[] {
  ensureInit();
  let results: PracticeQuestion[] = [];

  if (opts.subject) {
    const pool = textbookCache.get(opts.subject) || examCache.get(opts.subject);
    if (pool) results = [...pool];
  } else {
    for (const pool of textbookCache.values()) {
      results.push(...pool);
    }
    for (const pool of examCache.values()) {
      results.push(...pool);
    }
  }

  if (opts.chapter) results = results.filter(q => q.chapter === opts.chapter);
  if (opts.source) results = results.filter(q => q.source === opts.source);
  if (opts.difficulty) results = results.filter(q => q.difficulty === opts.difficulty);
  if (opts.year) results = results.filter(q => q.year === opts.year);
  if (opts.limit && opts.limit > 0) results = results.slice(0, opts.limit);

  return results;
}

/** 获取题库统计信息 */
export function getQuestionBankStats(): {
  total: number;
  bySubject: Record<string, number>;
  byDifficulty: Record<string, number>;
  bySource: Record<string, number>;
  needsReview: number;
} {
  ensureInit();
  const bySubject: Record<string, number> = {};
  const byDifficulty: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  let total = 0;
  let needsReviewCount = 0;

  for (const [subjectId, questions] of [...textbookCache, ...examCache]) {
    bySubject[subjectId] = questions.length;
    total += questions.length;
    for (const q of questions) {
      byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
      bySource[q.source] = (bySource[q.source] || 0) + 1;
      if (q.status === 'needs_review') needsReviewCount++;
    }
  }

  return { total, bySubject, byDifficulty, bySource, needsReview: needsReviewCount };
}
