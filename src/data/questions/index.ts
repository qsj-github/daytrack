import type { PracticeQuestion, QuestionSource, ContentBlock } from '../../types';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS, EXAM_YEARS } from './subjectsConfig';

const textbookCache = new Map<string, PracticeQuestion[]>();
const examCache = new Map<string, PracticeQuestion[]>();
const chapterCache = new Map<string, Set<string>>();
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
  // 保留 <a> <ul> <ol> <li> <h1-6> 等结构化标签；strong/b/em/i/u 与渲染层白名单对齐（保留粗体等格式）
  // 注意：使用 \b 词边界防止 i 匹配 <img>、a 匹配 <article> 等
  s = s.replace(/<\/?(?:div|p|span|font|center)\b[^>]*>/gi, '');
  // 只移除独占一行的孤立 ( 或 （（OCR 扫描残留）
  s = s.replace(/\n\s*[（(]\s*(?=\n|$)/g, '');
  // 去除末尾多余换行
  s = s.replace(/\n+$/, '');
  return s;
}

/**
 * 从题干文本中提取嵌入的选项。
 * 适配 OCR 常见格式：A.xxx B.xxx C.xxx D.xxx（换行或空格分隔）。
 * 返回提取到的选项数组及选项块在原文中的起始位置（用于从题干中截去选项块），
 * 或 null（未找到足够选项）。
 *
 * 收紧策略：只匹配文本后半段（题干末尾）出现的选项，
 * 避免误匹配题干正文中的 "A、B、C" 等描述性文字。
 */
function extractOptionsFromText(text: string): { options: string[]; blockStart: number } | null {
  if (!text) return null;

  // 只取文本后半段来搜索选项（后 60%），减少对题干正文的误匹配
  const searchStart = Math.floor(text.length * 0.4);
  const tail = text.slice(searchStart);

  // 查找 A./B./C./D. 开头的位置（要求后面跟至少 2 个非空白字符或特定格式）
  const markerRe = /[A-D]\s*[.．]\s*\S/g;
  const matches: { idx: number }[] = [];
  for (const m of tail.matchAll(markerRe)) {
    const idx = m.index;
    if (idx !== undefined) matches.push({ idx });
  }

  const firstMatch = matches[0];
  if (matches.length >= 2 && firstMatch) {
    const optionTail = tail.slice(firstMatch.idx);
    const parts = optionTail.split(/(?=[A-D]\s*[.．])/);
    const options = parts
      .map(p => p.replace(/\s+/g, ' ').trim())
      .filter(p => /^[A-D]\s*[.．]/.test(p));
    if (options.length >= 2) {
      return { options, blockStart: searchStart + firstMatch.idx };
    }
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
 * choice/multi-choice无答案、无选项且题干中也提取不到 → needs_review。
 * 题目文本引用图片（如下图/如图）但无任何图片 → needs_review。
 * essay/fill-blank等主观题不检查选项。
 */
function needsReview(raw: Record<string, unknown>): boolean {
  const type = (raw.type as string) || 'choice';
  const answer = normalizeAnswer(raw.answer);

  const isChoiceType = type === 'choice' || type === 'multi-choice';

  if (isChoiceType) {
    if (!answer) return true;
    if (!Array.isArray(raw.options) || (raw.options as unknown[]).length === 0) {
      const extracted = extractOptionsFromText((raw.question as string) || '');
      if (!extracted || extracted.options.length < 2) return true;
    }
  }

  const qText = (raw.question as string) || '';
  const hasRelatedImages = Array.isArray(raw.relatedImages) && (raw.relatedImages as string[]).length > 0;
  const hasImgTag = /<img\s/i.test(qText);
  const hasTableTag = /<table[\s>]/i.test(qText);
  if (questionReferencesImage(qText) && !hasRelatedImages && !hasImgTag && !hasTableTag) return true;

  return false;
}

/** 判断题目文本是否引用了图片 */
function questionReferencesImage(text: string): boolean {
  if (!text) return false;
  // 明确引用图片的短语（避免"图"单独出现时误匹配"graph"含义）
  return /下图|上图|如图|如下图|如上图|右图|左图|见图|图示|图中所示|所示.*下图|所示.*右图|所示.*左图|题\s*\d+\s*图|如题.*图/.test(text);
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
      // <img> — 图片（cleanText 已剥离外层 div，此处为裸 img）
      const srcM = match[6].match(/src=["']([^"']+)["']/);
      const altM = match[6].match(/alt=["']([^"']*)["']/);
      if (srcM) blocks.push({ type: 'image', src: srcM[1] ?? '', alt: altM?.[1] || '' });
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
/**
 * 将 HTML 中相对路径的 <img src="imgs/..."> 解析为绝对路径。
 * 解析/答案中的图片常为相对路径，需拼接真题图片目录才能正确加载。
 */
function resolveRelativeImgPaths(html: string | undefined, imageDir: string): string | undefined {
  if (!html || !imageDir) return html;
  // 兼容 imgs/ 与 images/ 两种相对前缀（MinerU 导入器使用 images/，渲染层 src 白名单只放行 / 开头路径）
  return html.replace(/<img\s+([^>]*?)src=["'](?:imgs|images)\/([^"']+)["']/gi, (_match, attrs, src) => {
    return `<img ${attrs}src="${imageDir}/${src}"`;
  });
}

/**
 * 从文本中提取所有 <img> 标签的 src 属性值
 */
function extractImgSrcsFromText(text: string): string[] {
  const result: string[] = [];
  const re = /<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = re.exec(text)) !== null) {
    const src = match[1];
    if (src !== undefined) result.push(src);
  }
  return result;
}

/**
 * 检查两个图片 URL 是否指向同一张图片（处理相对/绝对路径、文件名匹配）
 */
function isSameImage(src1: string, src2: string): boolean {
  if (src1 === src2) return true;
  const name1 = src1.split('/').pop()?.split('?')[0] || '';
  const name2 = src2.split('/').pop()?.split('?')[0] || '';
  return name1 === name2 && name1.length > 0;
}

/**
 * 智能图片插入：当题干有 relatedImages 但文本中没有 <img> 标签时，
 * 根据 "如下图"、"题X图" 等引用标记将图片插入到合适位置。
 * 采用全局收集+排序策略：按文档顺序收集所有引用点，逐个分配图片。
 * 返回插入了 <img> 标签的新文本。
 */
export function smartPlaceImages(text: string, images: string[]): string {
  if (!images || images.length === 0) return text;
  if (/<img\s/i.test(text)) return text;

  const allRefPatterns = [
    /如下图所示[，,。.、]?/g,
    /如图所示[，,。.、]?/g,
    /拓扑如图[所示]*[，,。.、]?/g,
    /过程如下图[所示]*[，,。.、]?/g,
    /如下图[，,。.、]?/g,
    /如图[所示0-9]*[，,。.、]?/g,
    /题\s*\d+[（(]\s*[a-zA-Z]\s*[)）]?\s*图所示[的]?[，,。.、]?/g,
    /题\s*\d+\s*图所示的?[，,。.、]?/g,
    /题\s*\d+\s*图[，,。.、]?/g,
    /右图所示[，,。.、]?/g,
    /左图所示[，,。.、]?/g,
    /图\s*\d+[（(]\s*[a-zA-Z]+\s*[)）]?\s*图?\s*所示[，,。.、]?/g,
    /如下.*图所示[，,。.、]?/g,
  ];

  interface RefPoint { index: number; endIndex: number; matched: string; }
  const refPoints: RefPoint[] = [];

  for (const pattern of allRefPatterns) {
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      const endIndex = m.index + m[0].length;
      refPoints.push({ index: m.index, endIndex, matched: m[0] });
    }
  }

  refPoints.sort((a, b) => a.index - b.index);

  const deduped: RefPoint[] = [];
  for (const rp of refPoints) {
    const overlaps = deduped.some(d => rp.index < d.endIndex && rp.endIndex > d.index);
    if (!overlaps) deduped.push(rp);
  }

  const validRefs: RefPoint[] = [];
  for (const rp of deduped) {
    const after = text.slice(rp.endIndex, rp.endIndex + 300);
    if (/^\s*<details[\s>]/.test(after) || /^\s*<table[\s>]/.test(after)) {
      continue;
    }
    validRefs.push(rp);
  }

  let result = text;
  let imgIdx = 0;

  for (let i = validRefs.length - 1; i >= 0; i--) {
    if (imgIdx >= images.length) break;
    const ref = validRefs[i];
    if (!ref) continue;
    const insertPos = ref.endIndex;
    const img = images[images.length - 1 - (imgIdx)];
    imgIdx++;
    const imgTag = `\n<img src="${img}" alt="题目配图" />\n`;
    result = result.slice(0, insertPos) + imgTag + result.slice(insertPos);
  }

  // 已放置的图片取自 images 末尾（images.length-1, images.length-2, ...），
  // 共放置 imgIdx 张，因此未放置的是前 (images.length - imgIdx) 张。
  const remaining = images.slice(0, images.length - imgIdx);

  if (remaining.length > 0) {
    const optionMatch = result.match(/\n\s*[A-D]\s*[.．]/);
    if (optionMatch && optionMatch.index !== undefined) {
      const beforeOpts = result.slice(0, optionMatch.index);
      const afterOpts = result.slice(optionMatch.index);
      const imgTags = remaining.map(src => `\n<img src="${src}" alt="题目配图" />\n`).join('');
      result = beforeOpts + imgTags + afterOpts;
    } else {
      const imgTags = remaining.map(src => `\n<img src="${src}" alt="题目配图" />\n`).join('');
      result = result + imgTags;
    }
  }

  return result;
}

/**
 * 过滤 relatedImages：移除已经在 contentBlocks 中作为 image block 存在的图片，避免重复渲染。
 */
function filterRelatedImages(relatedImages: string[] | undefined, contentBlocks: ContentBlock[] | undefined): string[] | undefined {
  if (!relatedImages || relatedImages.length === 0) return relatedImages;
  if (!contentBlocks) return relatedImages;
  const blockSrcs = new Set(
    contentBlocks.filter(b => b.type === 'image' && b.src).map(b => (b as { src: string }).src)
  );
  return relatedImages.filter(ri => !Array.from(blockSrcs).some(bs => isSameImage(bs, ri)));
}

/**
 * 检测题干文本是否被整段重复（OCR 扫描常见问题），
 * 若 text ≈ A + A 则只保留前半段。
 */
function deduplicateRepeatedText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 40) return text; // 太短不处理

  // 策略1: 精确对半重复  "AAAAAA" → "AAA"
  const halfLen = Math.floor(trimmed.length / 2);
  // 在中间位置附近寻找换行分界点
  for (let offset = 0; offset <= 20; offset++) {
    for (const pos of [halfLen + offset, halfLen - offset]) {
      if (pos < 20 || pos > trimmed.length - 20) continue;
      const before = trimmed.slice(0, pos).trim();
      const after = trimmed.slice(pos).trim();
      if (before.length < 20) continue;
      // 完全相同
      if (before === after) return before;
      // 仅差尾部标点
      if (before.replace(/[。.，,；;：:）)】】\s]+$/, '') === after.replace(/[。.，,；;：:）)】】\s]+$/, '')) return before;
    }
  }

  // 策略2: 基于换行的整段重复
  const lines = trimmed.split(/\n+/).filter(l => l.trim().length > 0);
  if (lines.length >= 4 && lines.length % 2 === 0) {
    const mid = lines.length / 2;
    const firstHalf = lines.slice(0, mid).join('\n').trim();
    const secondHalf = lines.slice(mid).join('\n').trim();
    if (firstHalf === secondHalf && firstHalf.length >= 20) return firstHalf;
  }

  return text;
}

/**
 * 当简答题的题干缺少小问但 answer 中有 ## 1）/ ## 1. 等小问标记时，
 * 从 answer 中提取小问标题追加到题干末尾（仅作提示，不修改 answer 本身）。
 * 例：answer="## 1）算法的基本设计思想\n## 2）算法实现" → 追加 "1）算法的基本设计思想\n2）算法实现"
 */
function promoteSubQuestionsFromAnswer(questionText: string, answer: string | undefined, type: string): string {
  if ((type !== 'essay' && type !== 'translation' && type !== 'writing') || !answer || !questionText) return questionText;
  // 如果题干已有 (1) / 1） / 1. 等小问标记，不追加
  if (/[（(]\s*\d+\s*[)）]|\d+\s*[）)]\s*[一-鿿]/.test(questionText)) return questionText;
  // 匹配 answer 中的 ## 1）xxx / ## 1.xxx / ## 1、xxx 等标记
  const subQPattern = /^##\s*(\d+\s*[）).、]\s*[^\n]+)/gm;
  const subQuestions: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = subQPattern.exec(answer)) !== null) {
    const subQ = m[1];
    if (subQ !== undefined) subQuestions.push(subQ.trim());
  }
  if (subQuestions.length < 2) return questionText;
  return questionText.trimEnd() + '\n' + subQuestions.join('\n');
}

// 简答题类型：需要补 maxScore（优先 raw.score，缺省 10）
const SHORT_ANSWER_TYPES: ReadonlySet<PracticeQuestion['type']> = new Set([
  'essay',
  'short-answer',
  'translation',
  'writing',
]);

export function enrichQuestion(raw: Record<string, unknown>, source: QuestionSource, sourceLabel: string, year?: number): PracticeQuestion {
  // 自动解包嵌套格式（universalExamImporter 输出的 content/assets 结构）
  raw = unwrapNestedRaw(raw);

  const type = (raw.type as PracticeQuestion['type']) || 'choice';
  let options = raw.options as string[] | undefined;
  let questionText = cleanText(raw.question);
  const rawRelatedImages = Array.isArray(raw.relatedImages) ? raw.relatedImages as string[] : undefined;

  // 过滤 relatedImages：排除仅出现在解析中的图片，避免解析图片渲染到题目区域。
  // 解析图片通过解析字段自身的 <img> 标签渲染，不需要重复添加到 relatedImages。
  let relatedImages = rawRelatedImages;
  if (relatedImages && relatedImages.length > 0) {
    const explanationText = typeof raw.explanation === 'string' ? raw.explanation : '';
    const rawQ = typeof raw.question === 'string' ? raw.question : '';
    const questionSrcs = extractImgSrcsFromText(rawQ);
    const explanationSrcs = extractImgSrcsFromText(explanationText);
    // 若图片仅在解析中有 <img> 标签而题干没有，从 relatedImages 中移除
    // （解析 <img> 标签会被 renderMathHtml 保留，无需通过 relatedImages 展示）
    if (questionSrcs.length === 0 && explanationSrcs.length > 0) {
      const filtered = relatedImages.filter(ri =>
        !explanationSrcs.some(es => isSameImage(es, ri))
      );
      // 若题干通过文字引用图片（如"题4图"），图片仍需通过 relatedImages 展示，保留原值
      if (!questionReferencesImage(rawQ)) {
        relatedImages = filtered;
      }
    }
  }

  // 选项为空时，尝试从题干文本中提取
  if ((!options || options.length === 0) && type === 'choice') {
    const rawQ = typeof raw.question === 'string' ? raw.question : '';
    const extracted = extractOptionsFromText(rawQ);
    if (extracted) {
      options = extracted.options;
      // 从题干中截去整个选项块（提取起点即块起点），避免题目正文重复显示选项。
      // 不用规范化文本反查原文位置——OCR 换行/噪声差异会导致反查失败而漏截断。
      if (extracted.blockStart > 0) {
        questionText = cleanText(rawQ.slice(0, extracted.blockStart));
      }
    }
  }

  // 注意：保留题干中的 <img> 标签（不剥离），以便 parseRawContentBlocks 提取为 image block 保持位置信息。
  // 重复图片将通过 filterRelatedImages 在构建 contentBlocks 后从 relatedImages 中移除。

  // 去重：检测并移除整段重复的题干文本（OCR 扫描问题）
  questionText = deduplicateRepeatedText(questionText);

  const answer = normalizeAnswer(raw.answer);
  const markReview = needsReview(raw);

  // 简答题：若题干缺少小问但 answer 中有 ## 1）等标记，追加小问到题干
  questionText = promoteSubQuestionsFromAnswer(questionText, answer, type);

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
  // 过滤 relatedImages：移除已在 contentBlocks 中存在的图片，避免重复渲染
  relatedImages = filterRelatedImages(relatedImages, contentBlocks);
  const imageDir = typeof raw.imageDir === 'string' ? raw.imageDir : undefined;

  return {
    id: raw.id as string,
    type: finalType,
    question: questionText,
    contentBlocks,
    imageDir,
    relatedImages,
    options,
    answer,
    explanation: raw.explanation != null ? cleanText(raw.explanation) : undefined,
    subject: raw.subject as string,
    chapter: raw.chapter as string | undefined,
    difficulty: normalizeDifficulty(raw.difficulty),
    source,
    sourceLabel,
    year,
    passage: (raw.passage as string) || undefined,
    passageHtml: (raw.passageHtml as string) || undefined,
    section: (raw.section as string) || undefined,
    referenceAnswer: (raw.referenceAnswer as string) || undefined,
    ...(typeof raw.nodeId === 'string' ? { nodeId: raw.nodeId } : {}),
    // 简答题补 maxScore：优先用 raw.score（ExamQuestion 元数据），缺省 10
    ...(SHORT_ANSWER_TYPES.has(finalType)
      ? { maxScore: (raw as { score?: number }).score ?? 10 }
      : {}),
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
    initPromise = ensureTextbookLoaded().catch(() => undefined);
  }
}

/**
 * 处理单份真题原始数据：enrich + 路径解析 + 智能图片定位。
 * 供 loadExamQuestionsById 和 ensureExamsLoaded 共用。
 */
async function processExamEntry(entry: typeof EXAM_SUBJECTS[number]): Promise<PracticeQuestion[]> {
  const examId = entry.id;
  const cached = examCache.get(examId);
  if (cached) return cached;
  const module = await entry.file();
  const rawQuestions = module.default as unknown as Record<string, unknown>[];
  const defaultImageDir = `/data/exams/${examId}`;
  const questions: PracticeQuestion[] = [];
  for (const q of rawQuestions) {
    try {
      const eq = enrichQuestion(q, 'exam', entry.name, entry.year);
      if (!eq.imageDir && eq.contentBlocks?.some(b => b.type === 'image')) {
        eq.imageDir = defaultImageDir;
      }
      if (eq.relatedImages && eq.relatedImages.length > 0) {
        const imgsDir = `${defaultImageDir}/imgs`;
        eq.relatedImages = eq.relatedImages.map(src => {
          if (src.startsWith('http') || src.startsWith('/')) return src;
          const filename = src.replace(/^(images|imgs)\//, '');
          return `${imgsDir}/${filename}`;
        });
        if (!eq.imageDir) eq.imageDir = imgsDir;
      }
      if (eq.explanation) eq.explanation = resolveRelativeImgPaths(eq.explanation, defaultImageDir) ?? eq.explanation;
      if (eq.answer) eq.answer = resolveRelativeImgPaths(eq.answer, defaultImageDir) ?? eq.answer;
      if (eq.question) eq.question = resolveRelativeImgPaths(eq.question, defaultImageDir) ?? eq.question;

      if (eq.relatedImages && eq.relatedImages.length > 0) {
        const hasInlineImg = /<img\s/i.test(eq.question);
        if (!hasInlineImg) {
          eq.question = smartPlaceImages(eq.question, eq.relatedImages);
          const newBlocks = parseRawContentBlocks(eq.question);
          if (newBlocks) {
            eq.contentBlocks = newBlocks;
            eq.relatedImages = filterRelatedImages(eq.relatedImages, eq.contentBlocks);
          }
        }
      }
      questions.push(eq);
    } catch (e) {
      console.error(`[processExamEntry] enrich failed: ${examId}`, e);
    }
  }
  const reviewCount = questions.filter(q => q.status === 'needs_review').length;
  if (reviewCount > 0) {
    console.warn(`[题库] ${entry.name}: ${reviewCount}/${questions.length} 道题标记为 needs_review（缺答案或选项）`);
  }
  const examChapters = new Set<string>();
  for (const q of questions) {
    if (q.chapter) examChapters.add(q.chapter);
  }
  chapterCache.set(examId, examChapters);
  examCache.set(examId, questions);
  return questions;
}

/** 只加载真题数据，不阻塞教材加载 */
function ensureExamsLoaded(): void {
  if (examPromise === null) {
    examPromise = (async () => {
      for (const exam of EXAM_SUBJECTS) {
        if (examCache.has(exam.id)) continue;
        try {
          await processExamEntry(exam);
        } catch (e) {
          console.error(`[题库] ${exam.name} 整体加载失败:`, e);
        }
      }
    })().catch((err) => { console.error('[题库] ensureExamsLoaded 失败:', err); });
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
    const first = questions[0];
    if (first && first.year === year) {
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
  const cached = examCache.get(examId);
  if (cached) return cached;
  const entry = EXAM_SUBJECTS.find(e => e.id === examId);
  if (!entry) return [];
  return processExamEntry(entry);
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
