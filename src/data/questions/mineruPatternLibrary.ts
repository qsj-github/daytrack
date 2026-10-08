/**
 * PatternLibrary - 从 MinerU OCR 数据中归纳的异常模式库
 *
 * 用于自动检测和修复 MinerU 解析的题目数据中的常见问题。
 * 每个 Pattern 包含：检测条件、严重级别、自动修复策略。
 */

export type Severity = 'error' | 'warning' | 'info';
export type FixStrategy = 'auto' | 'manual' | 'merge-existing';

export interface AnomalyPattern {
  id: string;
  name: string;
  description: string;
  severity: Severity;
  detect: (q: Record<string, unknown>, index: number) => boolean;
  fix?: (q: Record<string, unknown>, existing?: Record<string, unknown>) => Record<string, unknown>;
  fixStrategy: FixStrategy;
}

// ──────────────────── 辅助工具 ────────────────────

function getOptions(q: Record<string, unknown>): string[] {
  return (q.options as string[]) || [];
}

function getAnswer(q: Record<string, unknown>): string {
  return String(q.answer || '').trim();
}

function getContentBlocks(q: Record<string, unknown>): Record<string, unknown>[] {
  return (q.contentBlocks as Record<string, unknown>[]) || [];
}

function getQuestionText(q: Record<string, unknown>): string {
  return String(q.question || '');
}

// ──────────────────── Pattern 定义 ────────────────────

/** P01: 选择题选项不足 4 个（OCR 漏识别） */
const MISSING_OPTIONS: AnomalyPattern = {
  id: 'P01-MISSING-OPTIONS',
  name: '选项缺失',
  description: '选择题选项不足 4 个，OCR 可能漏识别了部分选项。常见原因：选项 A 无句点分隔符、选项嵌入题干。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'choice') return false;
    const opts = getOptions(q);
    return opts.length > 0 && opts.length < 4;
  },
  fix: (q, existing) => {
    if (!existing) return q;
    const existingOpts = getOptions(existing);
    if (existingOpts.length >= 4) {
      return { ...q, options: existingOpts };
    }
    return q;
  },
  fixStrategy: 'merge-existing',
};

/** P02: 选择题答案为空 */
const MISSING_ANSWER: AnomalyPattern = {
  id: 'P02-MISSING-ANSWER',
  name: '答案缺失',
  description: '选择题答案字段为 null 或空字符串。需要从其他数据源补充。',
  severity: 'error',
  detect: (q) => {
    return q.type === 'choice' && !getAnswer(q);
  },
  fix: (q, existing) => {
    if (!existing || !getAnswer(existing)) return q;
    return { ...q, answer: existing.answer };
  },
  fixStrategy: 'merge-existing',
};

/** P03: 选项 A 嵌入题干（OCR 常见问题） */
const OPTION_A_IN_QUESTION: AnomalyPattern = {
  id: 'P03-OPTION-A-IN-QUESTION',
  name: '选项A嵌入题干',
  description: '选项A的内容被OCR错误地拼接到题干末尾，且options数组中缺少选项A。常见模式：题干末尾出现 "A 仅X" 或 "A.xxx"。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'choice') return false;
    const text = getQuestionText(q);
    const opts = getOptions(q);
    // 题干末尾有 A 开头的选项文本
    const hasTrailingA = /\n\s*A[.．\s]\s*.+$|A\s+仅[^\n]+$/.test(text.trim());
    // 选项中没有以 A 开头的
    const noAOption = opts.length > 0 && !opts.some(o => /^A[.．\s]/.test(o));
    return hasTrailingA && noAOption;
  },
  fixStrategy: 'manual',
};

/** P04: contentBlocks 中包含 HTML 表格（应转为结构化格式） */
const HTML_TABLE_IN_BLOCKS: AnomalyPattern = {
  id: 'P04-HTML-TABLE-IN-BLOCKS',
  name: 'HTML表格未结构化',
  description: 'contentBlocks 中存在 type="table" 但使用 html 字符串而非结构化的 headers/rows。前端渲染时需要特殊处理。',
  severity: 'info',
  detect: (q) => {
    const blocks = getContentBlocks(q);
    return blocks.some(b => b.type === 'table' && typeof b.html === 'string');
  },
  fix: (q) => {
    // 保留 html 字段作为后备，前端已支持渲染
    return q;
  },
  fixStrategy: 'auto',
};

/** P05: contentBlocks 中包含 Mermaid 图表 */
const MERMAID_IN_BLOCKS: AnomalyPattern = {
  id: 'P05-MERMAID-IN-BLOCKS',
  name: 'Mermaid图表',
  description: 'contentBlocks 中包含 Mermaid 语法的代码块，用于表示树、图等数据结构。前端需要 Mermaid 渲染器支持。',
  severity: 'info',
  detect: (q) => {
    const blocks = getContentBlocks(q);
    return blocks.some(b => b.type === 'code' && b.language === 'mermaid');
  },
  fix: (q) => {
    // Mermaid 代码块保留原样，前端负责渲染
    return q;
  },
  fixStrategy: 'auto',
};

/** P06: 综合应用题答案为 null（41-47 题通常无标准答案） */
const ESSAY_NO_ANSWER: AnomalyPattern = {
  id: 'P06-ESSAY-NO-ANSWER',
  name: '综合题无答案',
  description: '综合应用题（short-answer/essay）的答案为 null，这在真题数据中是正常的（源PDF不含解析）。',
  severity: 'info',
  detect: (q) => {
    return (q.type === 'short-answer' || q.type === 'essay' || q.type === 'translation' || q.type === 'writing') && !getAnswer(q);
  },
  fix: (q) => {
    // 综合题无答案是正常的，不需修复
    return q;
  },
  fixStrategy: 'auto',
};

/** P07: 题干中包含多余空白 */
const EXTRA_WHITESPACE: AnomalyPattern = {
  id: 'P07-EXTRA-WHITESPACE',
  name: '多余空白',
  description: '题干文本中存在连续空格或行尾空白。',
  severity: 'info',
  detect: (q) => {
    const text = getQuestionText(q);
    return /\s{3,}/.test(text) || /[ \t]+$/.test(text);
  },
  fix: (q) => {
    const text = getQuestionText(q).replace(/\s{3,}/g, '  ').replace(/[ \t]+$/gm, '');
    return { ...q, question: text };
  },
  fixStrategy: 'auto',
};

/** P08: contentBlocks 中连续的 text 块可以合并 */
const ADJACENT_TEXT_BLOCKS: AnomalyPattern = {
  id: 'P08-ADJACENT-TEXT-BLOCKS',
  name: '相邻文本块',
  description: 'contentBlocks 中存在连续的 text 类型块，可能因 OCR 分段过细导致。可合并以改善渲染效果。',
  severity: 'info',
  detect: (q) => {
    const blocks = getContentBlocks(q);
    for (let i = 1; i < blocks.length; i++) {
      if (blocks[i]!.type === 'text' && blocks[i - 1]!.type === 'text') return true;
    }
    return false;
  },
  fix: (q) => {
    const blocks = getContentBlocks(q);
    if (blocks.length === 0) return q;
    const merged: Record<string, unknown>[] = [];
    for (const block of blocks) {
      const prev = merged[merged.length - 1];
      if (block.type === 'text' && prev?.type === 'text') {
        prev.text = String(prev.text) + '\n' + String(block.text);
      } else {
        merged.push({ ...block });
      }
    }
    return { ...q, contentBlocks: merged };
  },
  fixStrategy: 'auto',
};

/** P09: 答案格式异常（包含选项前缀如 "B.仅 II"） */
const ANSWER_WITH_OPTION_PREFIX: AnomalyPattern = {
  id: 'P09-ANSWER-FORMAT',
  name: '答案格式异常',
  description: '答案字段包含选项前缀（如 "B.仅 II"），应仅为字母（如 "B"）。',
  severity: 'warning',
  detect: (q) => {
    const ans = getAnswer(q);
    return /^[A-D][.．\s]/.test(ans) && ans.length > 2;
  },
  fix: (q) => {
    const ans = getAnswer(q);
    const letter = ans.charAt(0);
    return { ...q, answer: letter };
  },
  fixStrategy: 'auto',
};

/** P10: 非选择题有干扰选项（OCR 污染） */
const NON_CHOICE_HAS_OPTIONS: AnomalyPattern = {
  id: 'P10-NON-OPTIONS-HAS-OPTIONS',
  name: '非选择题含选项',
  description: '非选择题（short-answer/essay）中 options 字段不为空，可能是 OCR 数据污染。',
  severity: 'warning',
  detect: (q) => {
    return q.type !== 'choice' && q.type !== 'multi-choice' && getOptions(q).length > 0;
  },
  fix: (q) => {
    return { ...q, options: null };
  },
  fixStrategy: 'auto',
};

/** P11: ID 前缀不一致 */
const ID_PREFIX_MISMATCH: AnomalyPattern = {
  id: 'P11-ID-PREFIX',
  name: 'ID前缀不一致',
  description: 'MinerU 数据的 ID 前缀为 "mineru-"，与现有系统的 "exam-" 前缀不一致。导入时需要统一。',
  severity: 'warning',
  detect: (q) => {
    const id = String(q.id || '');
    return id.startsWith('mineru-');
  },
  fix: (q) => {
    const id = String(q.id || '');
    const newId = id.replace(/^mineru-(\d{4})-/, 'exam-');
    return { ...q, id: newId };
  },
  fixStrategy: 'auto',
};

/** P12: 考试说明误识别为题目（OCR常见问题） */
const EXAM_INSTRUCTIONS_AS_QUESTION: AnomalyPattern = {
  id: 'P12-EXAM-INSTRUCTIONS',
  name: '考试说明误识别',
  description: '题干内容为考试说明（如"答题前,考生须在试题册指定位置上填写考生编号"），不是真正的题目。应删除或标记为无效。',
  severity: 'error',
  detect: (q) => {
    const text = getQuestionText(q);
    const instructionPatterns = [
      /^答题前[，,]\s*考生须在/,
      /^考生须在试题册指定位置上/,
      /^考试结束[，,]\s*将答题卡/,
      /^选择题的答案必须涂写在答题卡/,
      /^填[（(]书[）)]写部分必须使用/,
      /^考生须把试题册上的/,
    ];
    return instructionPatterns.some(p => p.test(text.trim()));
  },
  fixStrategy: 'manual',
};

/** P13: 选项嵌入题干（英语阅读理解常见格式 [A] [B] [C] [D]） */
const OPTIONS_EMBEDDED_IN_QUESTION: AnomalyPattern = {
  id: 'P13-OPTIONS-EMBEDDED',
  name: '选项嵌入题干',
  description: '选项以 [A] [B] [C] [D] 格式嵌入题干文本中，需要提取为独立选项。常见于英语阅读理解题。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'short-answer' && q.type !== 'choice') return false;
    const text = getQuestionText(q);
    const opts = getOptions(q);
    // 题干中包含 [A] [B] [C] [D] 格式的选项（跨行匹配）
    const embeddedPattern = /\[A\]\s*[\s\S]+\[B\]\s*/;
    return embeddedPattern.test(text) && opts.length === 0;
  },
  fix: (q) => {
    const text = getQuestionText(q);
    // 提取 [A] [B] [C] [D] 格式的选项（跨行匹配）
    const optionPattern = /\[([A-D])\]\s*([^[]+?)(?=\s*\[[A-D]\]|$)/g;
    const options: string[] = [];
    let match;
    while ((match = optionPattern.exec(text)) !== null) {
      const optText = match[2]!.replace(/\n/g, ' ').trim();
      options.push(`${match[1]}. ${optText}`);
    }
    if (options.length >= 2) {
      // 从题干中移除选项部分
      const firstOptionIdx = text.indexOf('[A]');
      const questionText = firstOptionIdx > 0 ? text.substring(0, firstOptionIdx).trim() : text;
      return {
        ...q,
        question: questionText,
        options,
        type: 'choice',
      };
    }
    return q;
  },
  fixStrategy: 'auto',
};

/** P14: 题型标记错误（应为choice但标记为short-answer） */
const WRONG_QUESTION_TYPE: AnomalyPattern = {
  id: 'P14-WRONG-TYPE',
  name: '题型标记错误',
  description: '题干包含选项标记（A/B/C/D）但题型被标记为short-answer，应为choice。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'short-answer') return false;
    const text = getQuestionText(q);
    // 检测题干中是否有选项标记（跨行匹配）
    const hasOptions = /\[A\]\s*[\s\S]+\[B\]\s*/.test(text) ||
      /(?:^|\n)\s*A[.．]\s*.+\n\s*B[.．]\s*.+/.test(text);
    return hasOptions;
  },
  fixStrategy: 'manual',
};

/** P15: 英语阅读理解选项格式（无句点分隔） */
const ENGLISH_OPTIONS_NO_PERIOD: AnomalyPattern = {
  id: 'P15-ENGLISH-OPTIONS',
  name: '英语选项格式',
  description: '英语阅读理解选项使用 [A] 格式而非 A. 格式，需要标准化。',
  severity: 'info',
  detect: (q) => {
    const opts = getOptions(q);
    return opts.some(o => /^\[A-D\]\s*/.test(o));
  },
  fix: (q) => {
    const opts = getOptions(q);
    if (!opts) return q;
    const normalized = opts.map(o => o.replace(/^\[([A-D])\]\s*/, '$1. '));
    return { ...q, options: normalized };
  },
  fixStrategy: 'auto',
};

/** P16: 题干过短（可能是OCR截断） */
const QUESTION_TOO_SHORT: AnomalyPattern = {
  id: 'P16-QUESTION-SHORT',
  name: '题干过短',
  description: '题干文本过短（<10字符），可能是OCR截断或数据提取错误。',
  severity: 'warning',
  detect: (q) => {
    const text = getQuestionText(q);
    return text.length > 0 && text.length < 10;
  },
  fixStrategy: 'manual',
};

/** P17: 重复的题目ID */
const DUPLICATE_QUESTION_ID: AnomalyPattern = {
  id: 'P17-DUPLICATE-ID',
  name: '重复ID',
  description: '题目ID在同一试卷中重复出现。',
  severity: 'error',
  detect: (_q, _index) => {
    // 单题检测无法判断重复，需通过 detectDuplicateIds 批量检测
    return false;
  },
  fixStrategy: 'manual',
};

/** P18: 解析错位（explanation 内容与题目主题不匹配） */
const EXPLANATION_MISMATCH: AnomalyPattern = {
  id: 'P18-EXPLANATION-MISMATCH',
  name: '解析错位',
  description: '解析内容与题目主题不匹配（如数据结构题显示网络解析）。通过关键词交叉检测。',
  severity: 'error',
  detect: (q) => {
    const question = String(q.question || '');
    const explanation = String(q.explanation || '');
    if (!question || !explanation || explanation.length < 20) return false;

    // 各科目关键词
    const topicKeywords: Record<string, string[]> = {
      'data-structure': ['二叉树', '链表', '栈', '队列', '排序', '查找', '图', '哈夫曼', '散列', 'B树', 'AOE', '顶点'],
      'network': ['TCP', 'UDP', 'IP', '路由', '子网', '以太网', 'DHCP', 'DNS', 'HTTP', 'CSMA', 'SDN', 'MAC'],
      'os': ['进程', '线程', '信号量', '死锁', '页表', '虚拟内存', '磁盘', '文件系统', '管程', 'PV操作'],
      'co': ['CPU', 'ALU', '寄存器', 'Cache', '主存', '指令', '总线', '浮点', '补码', 'IEEE754', '流水线'],
    };

    // 检测题目属于哪个科目
    let questionTopic = '';
    let maxScore = 0;
    for (const [topic, keywords] of Object.entries(topicKeywords)) {
      const score = keywords.filter(k => question.includes(k)).length;
      if (score > maxScore) { maxScore = score; questionTopic = topic; }
    }

    // 检测解析属于哪个科目
    let explanationTopic = '';
    maxScore = 0;
    for (const [topic, keywords] of Object.entries(topicKeywords)) {
      const score = keywords.filter(k => explanation.includes(k)).length;
      if (score > maxScore) { maxScore = score; explanationTopic = topic; }
    }

    // 题目和解析科目不同 → 错位
    return questionTopic !== '' && explanationTopic !== '' && questionTopic !== explanationTopic;
  },
  fixStrategy: 'manual',
};

/** P19: 选项合并（多个选项被合并到一个字符串中） */
const MERGED_OPTIONS: AnomalyPattern = {
  id: 'P19-MERGED-OPTIONS',
  name: '选项合并',
  description: '多个选项被合并到一个字符串中（如 "A.xxx B.xxx"）。需要拆分为独立选项。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'choice' && q.type !== 'multi-choice') return false;
    const opts = getOptions(q);
    if (opts.length === 0) return false;
    // 检测单个选项中是否包含多个选项标记
    return opts.some(o => {
      const matches = o.match(/[A-D][.．]/g);
      return matches && matches.length >= 2;
    });
  },
  fix: (q) => {
    const opts = getOptions(q);
    const expanded: string[] = [];
    for (const opt of opts) {
      const parts = opt.split(/(?=[A-D]\s*[.．])/).map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        expanded.push(...parts);
      } else {
        expanded.push(opt);
      }
    }
    return { ...q, options: expanded };
  },
  fixStrategy: 'auto',
};

/** P20: 简答题 answer/explanation 重复 */
const ESSAY_ANSWER_SAME_AS_EXPLANATION: AnomalyPattern = {
  id: 'P20-ESSAY-DUPLICATE-FIELDS',
  name: '简答题答案与解析重复',
  description: '简答题的 answer 和 explanation 字段内容完全相同，应清空explanation只保留answer。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'short-answer' && q.type !== 'essay' && q.type !== 'translation' && q.type !== 'writing') return false;
    const answer = String(q.answer || '');
    const explanation = String(q.explanation || '');
    return answer.length > 0 && answer === explanation;
  },
  fix: (q) => {
    return { ...q, explanation: null };
  },
  fixStrategy: 'auto',
};

/** P21: OCR 常见错误模式自动修复 */
const OCR_ERROR_PATTERNS: AnomalyPattern = {
  id: 'P21-OCR-ERRORS',
  name: 'OCR识别错误',
  description: '题干中包含已知的 OCR 识别错误模式，可自动修正。',
  severity: 'warning',
  detect: (q) => {
    const text = getQuestionText(q) + ' ' + String(q.explanation || '');
    const patterns = [
      /三又树/, /皮皮灰/, /所有素的/, /对应 ir 的/, /灭置换/,
      /选计空间/, /子段/, /struet/, /存在位皮/,
    ];
    return patterns.some(p => p.test(text));
  },
  fix: (q) => {
    const OCR_FIXES: [RegExp, string][] = [
      [/三又树/g, '三叉树'],
      [/皮皮灰/g, ''],
      [/所有素的/g, '所有元素的'],
      [/对应 ir 的/g, '对应 in 的'],
      [/灭置换/g, '页置换'],
      [/选计空间/g, '地址空间'],
      [/子段/g, '字段'],
      [/struet/g, 'struct'],
      [/存在位皮皮灰/g, '存在位'],
      [/存在位皮/g, '存在位'],
    ];
    const result = { ...q };
    if (typeof result.question === 'string') {
      let text = result.question;
      for (const [pattern, fix] of OCR_FIXES) {
        text = text.replace(pattern, fix);
      }
      result.question = text;
    }
    if (typeof result.explanation === 'string') {
      let text = result.explanation;
      for (const [pattern, fix] of OCR_FIXES) {
        text = text.replace(pattern, fix);
      }
      result.explanation = text;
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P22: KaTeX 公式空格（$ 内有多余空格导致渲染异常） */
const KATEX_EXTRA_SPACES: AnomalyPattern = {
  id: 'P22-KATEX-SPACES',
  name: 'KaTeX公式空格',
  description: 'KaTeX 行内公式 $ 分隔符内有多余空格（如 "$ n(n>2) $"），导致公式占整行。',
  severity: 'warning',
  detect: (q) => {
    const text = getQuestionText(q) + ' ' + String(q.explanation || '');
    return /\$\s+[^$]/.test(text) || /[^$]\s+\$/.test(text);
  },
  fix: (q) => {
    const cleanKatex = (text: string): string => {
      // 仅处理 $...$ 内部的边缘空格，避免把 "$x$ $y$" 拼成 "$x$$y$"（误判为块级公式）
      return text.replace(/\$([^$\n]+)\$/g, (_m, inner: string) => `$${inner.trim()}$`);
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = cleanKatex(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = cleanKatex(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P23: 选择题答案为 null（源数据完全缺失） */
const CHOICE_ANSWER_NULL: AnomalyPattern = {
  id: 'P23-CHOICE-ANSWER-NULL',
  name: '选择题答案为null',
  description: '选择题的 answer 字段为 null（不是空字符串），说明数据源中完全缺失答案。',
  severity: 'error',
  detect: (q) => {
    return q.type === 'choice' && q.answer === null;
  },
  fix: (q, existing) => {
    if (existing && existing.answer) {
      return { ...q, answer: existing.answer };
    }
    return q;
  },
  fixStrategy: 'merge-existing',
};

/** P24: 解析中包含未清理的 HTML 标签（<table>、<eq> 等） */
const EXPLANATION_RAW_HTML: AnomalyPattern = {
  id: 'P24-EXPLANATION-HTML',
  name: '解析含原始HTML',
  description: 'explanation 字段中包含 <table>、<eq> 等 HTML 标签，需要清理或转换为 KaTeX。',
  severity: 'warning',
  detect: (q) => {
    const exp = String(q.explanation || '');
    if (!exp) return false;
    return /<eq>|<\/eq>|<table|<\/table>|<tr|<\/tr>|<td|<\/td/.test(exp);
  },
  fix: (q) => {
    const exp = String(q.explanation || '');
    let cleaned = exp;
    // <eq>...</eq> → $...$ (inline math)
    cleaned = cleaned.replace(/<eq>(.*?)<\/eq>/g, '$$$1$$');
    // <table>...</table> → 保留文本内容
    cleaned = cleaned.replace(/<table[^>]*>/gi, '');
    cleaned = cleaned.replace(/<\/table>/gi, '');
    cleaned = cleaned.replace(/<tr[^>]*>/gi, '');
    cleaned = cleaned.replace(/<\/tr>/gi, ' | ');
    cleaned = cleaned.replace(/<td[^>]*>/gi, '');
    cleaned = cleaned.replace(/<\/td>/gi, ' ');
    cleaned = cleaned.replace(/<td[^>]* colspan="\d+">/gi, '');
    // 清理多余空格
    cleaned = cleaned.replace(/\s{3,}/g, '  ').trim();
    return { ...q, explanation: cleaned };
  },
  fixStrategy: 'auto',
};

/** P25: LaTeX 公式包含 OCR 垃圾字符（\mathscr、{ : }、{ \} 等） */
const LATEX_OCR_GARBAGE: AnomalyPattern = {
  id: 'P25-LATEX-GARBAGE',
  name: 'LaTeX公式垃圾字符',
  description: 'LaTeX 公式中包含 OCR 产生的垃圾字符（如 \\mathscr{Q}、{ : }$、{ \\}），导致渲染失败。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 检测常见的 LaTeX OCR 垃圾模式
    const garbagePatterns = [
      /\\mathscr\s*\{[^}]+\}/,     // \mathocr{Q} etc
      /\{ :\s*\}/,                   // { : }
      /\{ \\}/,                       // { \}
      /\}\\s*\$/,                     // }$ (broken delimiter)
      /\\begin\{array\}\{[^}]*\}\{/, // \begin{array}{r}{ (extra brace)
      /\\mathcal\s*\{[^}]+\}\s*\]/,  // \mathcal{L}]
      /\\dot\s*\{\s*x\s*\}/,        // \dot{x} (in wrong context)
    ];
    return garbagePatterns.some(p => p.test(text));
  },
  fix: (q) => {
    const cleanLatex = (text: string): string => {
      let s = text;
      // Remove \mathocr{X} → X
      s = s.replace(/\\mathscr\s*\{([^}]+)\}/g, '$1');
      // Remove { : } → ;
      s = s.replace(/\{ :\s*\}/g, ';');
      // Remove { \} → }
      s = s.replace(/\{ \\}/g, '}');
      // Fix broken array: \begin{array}{r}{ → \begin{array}{r}
      s = s.replace(/\\begin\{array\}\{([^}]*)\}\{/g, '\\begin{array}{$1}');
      // Remove \mathcal{L}] → L
      s = s.replace(/\\mathcal\s*\{([^}]+)\}\s*\]/g, '$1]');
      // Fix extra spaces in LaTeX: \log _ { 2 } → \log_2
      s = s.replace(/\\log\s+_\s*\{\s*(\d+)\s*\}/g, '\\log_{$1}');
      s = s.replace(/\\log\s+_\s*(\d+)/g, '\\log_{$1}');
      // Fix \times with spaces
      s = s.replace(/\\times\s+/g, '\\times ');
      return s;
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = cleanLatex(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = cleanLatex(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P26: LaTeX 双重转义（\\\\overline 而非 \\overline） */
const LATEX_DOUBLE_ESCAPED: AnomalyPattern = {
  id: 'P26-LATEX-DOUBLE-ESCAPED',
  name: 'LaTeX双重转义',
  description: 'LaTeX 命令被双重转义（如 \\\\overline 而非 \\overline），导致前端显示为字面量而非公式。',
  severity: 'error',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 检测连续两个反斜杠后跟 LaTeX 命令名
    return /\\\\(overline|cdot|lceil|rceil|log|times|approx|frac|sqrt|sum|int|left|right|mathrm|text|begin|end|cline|multicolumn)\b/.test(text);
  },
  fix: (q) => {
    const fixDoubleEscape = (text: string): string => {
      // \\overline → \overline, \\cdot → \cdot, etc.
      return text.replace(
        /\\\\(overline|cdot|lceil|rceil|log|times|approx|frac|sqrt|sum|int|left|right|mathrm|text|begin|end|cline|multicolumn)/g,
        '\\$1',
      );
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = fixDoubleEscape(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = fixDoubleEscape(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P27: 裸 LaTeX 命令在 $ 分隔符外（如 F_{15} 未被 $ 包裹） */
const BARE_LATEX_OUTSIDE_DELIMITERS: AnomalyPattern = {
  id: 'P27-BARE-LATEX',
  name: '裸LaTeX未包裹',
  description: 'LaTeX 命令（如 F_{15}、\\overline 等）不在 $...$ 或 $$...$$ 分隔符内，前端无法渲染为公式。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 去除 $...$ 和 $$...$$ 内的内容后，检测残留的 LaTeX 命令
    const stripped = text.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]+\$/g, '');
    return /F_\{|\\overline|\\cdot|\\frac|\\sqrt|\\lceil|\\rceil|\\times|\\approx|\\log_|\\sum|\\int/.test(stripped);
  },
  fix: (q) => {
    // 无法自动修复——需要理解上下文判断哪些应该包裹在 $ 中
    return q;
  },
  fixStrategy: 'manual',
};

/** P28: LaTeX 数字内有空格（如 \frac{6 4} → \frac{64}） */
const LATEX_SPACED_NUMBERS: AnomalyPattern = {
  id: 'P28-LATEX-SPACED-NUMS',
  name: 'LaTeX数字空格',
  description: 'LaTeX 公式中的数字被空格分隔（如 {6 4}、{1 0 0}），导致渲染错误。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 在 $ 或 $$ 内检测数字中间有空格的模式
    const mathBlocks = text.match(/\$\$[\s\S]*?\$\$/g) || [];
    const inlineMath = text.match(/\$[^$]+\$/g) || [];
    const allMath = [...mathBlocks, ...inlineMath].join(' ');
    return /\b\d\s+\d/.test(allMath) || /\\frac\s*\{\s*\d\s+\d/.test(allMath);
  },
  fix: (q) => {
    const cleanSpaces = (text: string): string => {
      // Fix \frac{6 4} → \frac{64}
      let s = text.replace(/\\frac\s*\{\s*(\d)\s+(\d)\s*\}/g, '\\frac{$1$2}');
      // Fix {1 0 0} → {100} inside math
      s = s.replace(/\{\s*(\d)\s+(\d)\s+(\d)\s*\}/g, '{$1$2$3}');
      // Fix {1 0} → {10}
      s = s.replace(/\{\s*(\d)\s+(\d)\s*\}/g, '{$1$2}');
      // Fix ^ {6} → ^{6}
      s = s.replace(/\^\s*\{/g, '^{'  );
      // Fix 1. 51 → 1.51
      s = s.replace(/(\d)\.\s+(\d)/g, '$1.$2');
      return s;
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = cleanSpaces(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = cleanSpaces(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P19: 多图题目遗漏图片 — 题干提及多张图但 relatedImages 不足 */
const MULTI_IMAGE_MISSING: AnomalyPattern = {
  id: 'P19-MULTI-IMAGE-MISSING',
  name: '多图题目遗漏图片',
  description: '题干提及多张图（如"题45(a)图"和"题45(b)图"），但 relatedImages 数组长度不足。常见原因：MinerU table 块含 image_source 但被忽略。',
  severity: 'error',
  detect: (q) => {
    const text = getQuestionText(q);
    // 检测 "图X(a)" 和 "图X(b)" 模式，或 "题X(a)图" 和 "题X(b)图"
    const figureRefs = text.match(/[（(][a-z][)）]\s*图|[（(][a-z][)）]/gi) || [];
    if (figureRefs.length < 2) return false;
    const images = (q.relatedImages as string[]) || [];
    return images.length < figureRefs.length;
  },
  fixStrategy: 'manual',
};

/** P20: 图片与题目不匹配 — 多道题共用同一张图片 */
const IMAGE_MISMATCH: AnomalyPattern = {
  id: 'P20-IMAGE-MISMATCH',
  name: '图片与题目不匹配',
  description: '多道题共用同一张图片（如都引用img_XXXX_01.jpg），但题目内容完全不同。需要从mineru_exam.json读取正确映射并修复。',
  severity: 'error',
  detect: (_q, _index) => {
    // P20需要批量检测，单题无法判断
    return false;
  },
  fixStrategy: 'manual',
};

/**
 * 检测P20图片匹配问题（批量检测）
 * 返回需要修复的题目列表
 */
export function detectImageMismatch(
  questions: Record<string, unknown>[],
  year: number,
): { questionId: string; questionIndex: number; currentImages: string[] }[] {
  const mismatches: { questionId: string; questionIndex: number; currentImages: string[] }[] = [];
  
  // 统计每张图片被多少题引用
  const imageRefCount = new Map<string, number>();
  const imageToQuestions = new Map<string, string[]>();
  
  for (const q of questions) {
    const relatedImages = (q.relatedImages as string[]) || [];
    for (const img of relatedImages) {
      imageRefCount.set(img, (imageRefCount.get(img) || 0) + 1);
      const qList = imageToQuestions.get(img) || [];
      qList.push(String(q.id || ''));
      imageToQuestions.set(img, qList);
    }
  }
  
  // 找出被多道题引用的图片
  for (const [img, count] of imageRefCount) {
    if (count > 1) {
      // 检查是否是第一张图片（通常是错误映射）
      const firstImagePattern = `img_${year}_01.jpg`;
      if (img.includes(firstImagePattern)) {
        // 这些题都引用了第一张图片，可能是错误映射
        for (const qId of imageToQuestions.get(img) || []) {
          const qIndex = questions.findIndex(q => q.id === qId);
          if (qIndex >= 0) {
            mismatches.push({
              questionId: qId,
              questionIndex: qIndex,
              currentImages: (questions[qIndex]!.relatedImages as string[]) || [],
            });
          }
        }
      }
    }
  }
  
  // 额外检查：如果多道题都引用同一张图片，也可能是错误映射
  for (const [img, count] of imageRefCount) {
    if (count > 1 && !img.includes(`img_${year}_01.jpg`)) {
      // 检查这些题是否应该有不同的图片
      const questionIds = imageToQuestions.get(img) || [];
      if (questionIds.length > 1) {
        // 这些题都引用了同一张图片，可能是错误映射
        for (const qId of questionIds) {
          const qIndex = questions.findIndex(q => q.id === qId);
          if (qIndex >= 0 && !mismatches.some(m => m.questionId === qId)) {
            mismatches.push({
              questionId: qId,
              questionIndex: qIndex,
              currentImages: (questions[qIndex]!.relatedImages as string[]) || [],
            });
          }
        }
      }
    }
  }
  
  return mismatches;
}

/**
 * 从mineru_exam.json读取正确的图片映射
 */
export function loadImageMappingFromMineru(
  mineruFilePath: string,
): Map<number, string[]> {
  const mapping = new Map<number, string[]>();
  
  try {
    // 使用动态import代替require
    const fs = eval('require')('fs');
    if (!fs.existsSync(mineruFilePath)) {
      return mapping;
    }
    
    const data = JSON.parse(fs.readFileSync(mineruFilePath, 'utf-8')) as Record<string, unknown>[];
    
    for (const q of data) {
      const id = String(q.id || '');
      const match = id.match(/mineru-(\d{4})-(\d+)/);
      if (!match) continue;
      
      const num = parseInt(match[2]!);
      const images = (q.images as string[]) || [];
      if (images.length > 0) {
        mapping.set(num, images);
      }
    }
  } catch (e) {
    // 忽略错误
  }
  
  return mapping;
}

/**
 * 从full.md读取正确的图片映射
 */
export function loadImageMappingFromMd(
  mdFilePath: string,
): Map<number, string[]> {
  const mapping = new Map<number, string[]>();
  
  try {
    // 使用动态import代替require
    const fs = eval('require')('fs');
    if (!fs.existsSync(mdFilePath)) {
      return mapping;
    }
    
    const content = fs.readFileSync(mdFilePath, 'utf-8');
    const lines = content.split('\n');
    let currentQuestion = 0;
    
    for (const line of lines) {
      // 检查是否是题号行
      const questionMatch = line.match(/^(\d+)\.\s/);
      if (questionMatch) {
        currentQuestion = parseInt(questionMatch[1]);
        if (!mapping.has(currentQuestion)) {
          mapping.set(currentQuestion, []);
        }
      }
      
      // 检查是否是图片行
      const imageMatches = line.matchAll(/!\[.*?\]\((images\/[^)]+)\)/g);
      for (const match of imageMatches) {
        if (currentQuestion > 0) {
          const images = mapping.get(currentQuestion) || [];
          images.push(match[1]);
          mapping.set(currentQuestion, images);
        }
      }
    }
  } catch (e) {
    // 忽略错误
  }
  
  return mapping;
}

/**
 * 修复P20图片匹配问题
 * 从mineru_exam.json或full.md读取正确映射，更新exam.json
 */
export function fixImageMismatch(
  questions: Record<string, unknown>[],
  imageMapping: Map<number, string[]>,
  examIdPrefix: string,
): { fixed: number; details: string[] } {
  const details: string[] = [];
  let fixed = 0;
  
  for (const q of questions) {
    const examId = String(q.id || '');
    const match = examId.match(new RegExp(`^${examIdPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d{3})$`));
    if (!match) continue;
    
    const questionNum = parseInt(match[1]!);
    const correctImages = imageMapping.get(questionNum);
    
    if (!correctImages || correctImages.length === 0) continue;
    
    // 检查当前的relatedImages是否正确
    const currentImages = (q.relatedImages as string[]) || [];
    
    // 如果当前图片指向第一张图片（错误映射），则更新
    const firstImagePattern = /img_\d{4}_01\.jpg/;
    if (currentImages.length > 0 && currentImages.some(img => firstImagePattern.test(img))) {
      // 更新relatedImages
      q.relatedImages = correctImages.map(img => {
        // 将images/hash.jpg格式转换为绝对路径
        if (img.startsWith('images/')) {
          // 需要转换为绝对路径
          // 这里需要根据实际情况调整
          return img;
        }
        return img;
      });
      
      details.push(`${examId}: 更新relatedImages (${currentImages.length}张 → ${correctImages.length}张)`);
      fixed++;
    }
  }
  
  return { fixed, details };
}

/** P45: 跨页文本拼接 — 相邻文本块末尾无标点且下一块首字符非题号 */
const CROSS_PAGE_TEXT_MERGE: AnomalyPattern = {
  id: 'P45-CROSS-PAGE-MERGE',
  name: '跨页文本拼接',
  description: '题目文本在页面边界处被截断，末尾无标点且下一块首字符非题号，可能需要合并。',
  severity: 'warning',
  detect: (q) => {
    const text = getQuestionText(q);
    if (!text || text.length < 10) return false;
    // 检查末尾是否为汉字或英文字母（非标点结尾）
    const endsMidWord = /[\u4e00-\u9fa5a-zA-Z]$/.test(text);
    // 检查是否包含页眉页脚噪音
    const hasPageNoise = /第\s*\d+\s*页|共\s*\d+\s*页|Page\s*\d+/i.test(text);
    return endsMidWord || hasPageNoise;
  },
  fix: (q) => {
    let text = getQuestionText(q);
    // 移除页眉页脚噪音
    text = text.replace(/第\s*\d+\s*页|共\s*\d+\s*页|Page\s*\d+/gi, '').trim();
    // 移除末尾不完整的词（保留到最后一个完整句子）
    const lastPunct = Math.max(
      text.lastIndexOf('。'),
      text.lastIndexOf('？'),
      text.lastIndexOf('！'),
      text.lastIndexOf('.'),
      text.lastIndexOf('?'),
      text.lastIndexOf('!'),
    );
    if (lastPunct > 0 && lastPunct < text.length - 1) {
      text = text.substring(0, lastPunct + 1);
    }
    return { ...q, question: text };
  },
  fixStrategy: 'auto',
};

/** P46: 伪表格重建 — 连续多行匹配对齐模式 */
const PSEUDO_TABLE_REBUILD: AnomalyPattern = {
  id: 'P46-PSEUDO-TABLE',
  name: '伪表格重建',
  description: '连续多行匹配对齐模式（如参数表），应转为结构化table块。',
  severity: 'info',
  detect: (q) => {
    const text = getQuestionText(q);
    if (!text) return false;
    // 检测连续的 "名称 值" 对齐模式
    const lines = text.split('\n');
    let alignedCount = 0;
    for (const line of lines) {
      if (/^\s*\w+\s+[\d.]+\s*$/.test(line) || /^\s*[\u4e00-\u9fa5]+\s*[:：]\s*[\d.]+/.test(line)) {
        alignedCount++;
      }
    }
    return alignedCount >= 3;
  },
  fixStrategy: 'auto',
};

/** P47: LaTeX环境完整性 — 检测begin/end对 */
const LATEX_ENVIRONMENT_COMPLETE: AnomalyPattern = {
  id: 'P47-LATEX-ENV-COMPLETE',
  name: 'LaTeX环境完整性',
  description: 'LaTeX环境(如\\begin{aligned})缺少对应的\\end标签，导致公式渲染崩溃。',
  severity: 'error',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 提取所有 \begin{xxx} 和 \end{xxx}
    const begins = text.match(/\\begin\{([^}]+)\}/g) || [];
    const ends = text.match(/\\end\{([^}]+)\}/g) || [];
    // 检查是否匹配
    if (begins.length !== ends.length) return true;
    // 检查环境名称是否匹配
    const beginNames = begins.map(b => b.replace(/\\begin\{([^}]+)\}/, '$1')).sort();
    const endNames = ends.map(e => e.replace(/\\end\{([^}]+)\}/, '$1')).sort();
    return JSON.stringify(beginNames) !== JSON.stringify(endNames);
  },
  fix: (q) => {
    const fixLatexEnv = (text: string): string => {
      // 移除孤立的 \begin{xxx} 或 \end{xxx}
      let result = text;
      const begins = result.match(/\\begin\{([^}]+)\}/g) || [];
      const ends = result.match(/\\end\{([^}]+)\}/g) || [];
      if (begins.length > ends.length) {
        // 有多余的 \begin，移除最后一个
        const lastBegin = result.lastIndexOf('\\begin{');
        const envName = result.substring(lastBegin).match(/\\begin\{([^}]+)\}/)?.[1];
        if (envName) {
          result = result.replace(new RegExp(`\\\\begin\\{${envName}\\}\\s*$`), '');
        }
      } else if (ends.length > begins.length) {
        // 有多余的 \end，移除最后一个
        const lastEnd = result.lastIndexOf('\\end{');
        const envName = result.substring(lastEnd).match(/\\end\{([^}]+)\}/)?.[1];
        if (envName) {
          result = result.replace(new RegExp(`\\\\end\\{${envName}\\}\\s*$`), '');
        }
      }
      return result;
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = fixLatexEnv(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = fixLatexEnv(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P48: 多选题特征推断 — 答案含多个字母但type为choice */
const MULTI_CHOICE_INFERENCE: AnomalyPattern = {
  id: 'P48-MULTI-CHOICE-INFERENCE',
  name: '多选题特征推断',
  description: '答案字段包含2个或以上字母（如"ABD"）但题型标记为choice，应为multi-choice。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'choice') return false;
    const answer = getAnswer(q);
    // 检查答案是否包含2个以上字母（去除分隔符后）
    const letters = answer.replace(/[^A-D]/g, '');
    return letters.length >= 2;
  },
  fix: (q) => {
    return { ...q, type: 'multi-choice' };
  },
  fixStrategy: 'auto',
};

/** P49: 图片完整性校验 — base64数据有效性 */
const IMAGE_INTEGRITY_VALIDATION: AnomalyPattern = {
  id: 'P49-IMAGE-VALIDATION',
  name: '图片完整性校验',
  description: '图片base64数据可能被截断（长度不是4的倍数）或无法正常decode。',
  severity: 'error',
  detect: (q) => {
    // 检查question和explanation中的base64图片
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    const base64Match = text.match(/data:image\/[^;]+;base64,([A-Za-z0-9+/=]+)/);
    if (!base64Match) return false;
    const base64 = base64Match[1]!;
    // 检查长度是否为4的倍数
    if (base64.length % 4 !== 0) return true;
    // 尝试decode
    try {
      atob(base64);
      return false;
    } catch {
      return true;
    }
  },
  fixStrategy: 'manual',
};

/** P50: 私有区字符映射 — Unicode Private Use Area */
const UNICODE_PUA_MAPPING: AnomalyPattern = {
  id: 'P50-UNICODE-PUA',
  name: '私有区字符映射',
  description: '文本包含Unicode Private Use Area字符（U+E000-U+F8FF），显示为方框□。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    // 检测PUA字符
    return /[\uE000-\uF8FF]/.test(text);
  },
  fix: (q) => {
    // PUA字符替换映射表（常见OCR映射）
    const PUA_MAP: Record<string, string> = {
      '\uE000': '→', '\uE001': '←', '\uE002': '↑', '\uE003': '↓',
      '\uE004': '≥', '\uE005': '≤', '\uE006': '≠', '\uE007': '≈',
      '\uE008': '∈', '\uE009': '∉', '\uE00A': '⊂', '\uE00B': '⊃',
      '\uE00C': '∪', '\uE00D': '∩', '\uE00E': '∅', '\uE00F': '∞',
    };
    const fixPUA = (text: string): string => {
      let result = text;
      for (const [char, replacement] of Object.entries(PUA_MAP)) {
        result = result.split(char).join(replacement);
      }
      // 移除未映射的PUA字符
      result = result.replace(/[\uE000-\uF8FF]/g, '');
      return result;
    };
    const result = { ...q };
    if (typeof result.question === 'string') {
      result.question = fixPUA(result.question);
    }
    if (typeof result.explanation === 'string') {
      result.explanation = fixPUA(result.explanation);
    }
    return result;
  },
  fixStrategy: 'auto',
};

/** P53: question字段混入答案表格/解析 */
const QUESTION_FIELD_CONTAMINATION: AnomalyPattern = {
  id: 'P53-QUESTION-CONTAMINATION',
  name: 'question字段混入答案表格/解析',
  description: 'question字段混入了答案表格（如# 2016年<table>...）、解析标题（如## 1. 解析:）等非题目内容。原因是OCR解析时文本截断，将后续内容错误拼接到题目中。',
  severity: 'error',
  detect: (q) => {
    const text = getQuestionText(q);
    // 检测答案表格标志
    if (/#\s*\d{4}\s*年.*<table>/i.test(text)) return true;
    // 检测解析标题
    if (/##\s*\d+\.\s*解析/.test(text)) return true;
    // 检测选择题答案表格
    if (/<tr><td>\d+\.<\/td><td>[A-D]<\/td>/.test(text)) return true;
    // 检测计算机专业基础综合考试真题思路分析
    if (/计算机专业基础综合考试真题思路分析/.test(text)) return true;
    return false;
  },
  fix: (q) => {
    let text = getQuestionText(q);
    
    // 移除答案表格及其后所有内容
    const tablePatterns = [
      /#\s*\d{4}\s*年.*$/ms,
      /计算机专业基础综合考试真题思路分析.*$/ms,
      /<tr><td>\d+\.<\/td><td>[A-D]<\/td>.*$/ms,
    ];
    
    for (const pattern of tablePatterns) {
      const match = text.match(pattern);
      if (match && match.index !== undefined) {
        text = text.substring(0, match.index).trim();
      }
    }
    
    // 移除解析标题及其后所有内容
    const explMatch = text.match(/\n##\s*\d+\.\s*解析/);
    if (explMatch && explMatch.index !== undefined) {
      text = text.substring(0, explMatch.index).trim();
    }
    
    // 移除残留的章节标题
    text = text.replace(/\n# 20\d{2} 年计算机学科专业基础综合试题参考答案.*$/ms, '');
    text = text.replace(/\n## 一、单项选择题.*$/ms, '');
    
    return { ...q, question: text };
  },
  fixStrategy: 'auto',
};

// ──────────────────── 截断检测函数 ────────────────────

/**
 * 字段级截断检测
 * 检查文本是否在词中间被截断（末尾为汉字或英文字母，非标点结尾）
 */
export function detectFieldTruncation(text: string): boolean {
  if (!text || text.length < 5) return false;
  return /[\u4e00-\u9fa5a-zA-Z]$/.test(text);
}

/**
 * 数组级截断检测（选项D丢失）
 * 当options.length===3且下一题question开头含"D."时触发
 */
export function detectOptionTruncation(
  q: Record<string, unknown>,
  nextQ?: Record<string, unknown>,
): boolean {
  if (q.type !== 'choice') return false;
  const opts = getOptions(q);
  if (opts.length !== 3 || !nextQ) return false;
  const nextText = getQuestionText(nextQ);
  return /^D[.．\s]/.test(nextText) || /^\(D\)/.test(nextText);
}

/**
 * 文件级截断预检
 * 检查JSON文件是否完整可解析
 */
export function validateJsonFile(content: string): { valid: boolean; error?: string } {
  try {
    JSON.parse(content);
    return { valid: true };
  } catch (e) {
    const trimmed = content.trimEnd();
    if (!trimmed.endsWith(']') && !trimmed.endsWith('}')) {
      return { valid: false, error: 'File truncated - missing closing bracket' };
    }
    return { valid: false, error: (e as Error).message };
  }
}

/** P51: LaTeX floor/ceiling函数未转换 */
const LATEX_FLOOR_CEILING: AnomalyPattern = {
  id: 'P51-LATEX-FLOOR-CEILING',
  name: 'LaTeX floor/ceiling函数未转换',
  description: 'LaTeX的\\left\\lfloor...\\right\\rfloor未转换为⌊...⌋符号。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '') + ' ' + String(q.answer || '');
    return /\\left\\lfloor|\\right\\rfloor|\\left\\lceil|\\right\\rceil/.test(text);
  },
  fix: (q) => {
    const fixFloor = (text: string): string => {
      let fixed = text;
      fixed = fixed.replace(/\\left\\lfloor\s*/g, '⌊');
      fixed = fixed.replace(/\s*\\right\\rfloor/g, '⌋');
      fixed = fixed.replace(/\\left\\lceil\s*/g, '⌈');
      fixed = fixed.replace(/\s*\\right\\rceil/g, '⌉');
      return fixed;
    };
    const result = { ...q };
    if (typeof result.question === 'string') result.question = fixFloor(result.question);
    if (typeof result.explanation === 'string') result.explanation = fixFloor(result.explanation);
    if (typeof result.answer === 'string') result.answer = fixFloor(result.answer);
    return result;
  },
  fixStrategy: 'auto',
};

/** P52: LaTeX text命令未转换 */
const LATEX_TEXT_COMMAND: AnomalyPattern = {
  id: 'P52-LATEX-TEXT-COMMAND',
  name: 'LaTeX text命令未转换',
  description: 'LaTeX的\\text{...}应转换为\\mathrm{...}以正确渲染。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '') + ' ' + String(q.answer || '');
    return /\\text\{[^}]+\}/.test(text);
  },
  fix: (q) => {
    const fixText = (text: string): string => text.replace(/\\text\{([^}]+)\}/g, '\\mathrm{$1}');
    const result = { ...q };
    if (typeof result.question === 'string') result.question = fixText(result.question);
    if (typeof result.explanation === 'string') result.explanation = fixText(result.explanation);
    if (typeof result.answer === 'string') result.answer = fixText(result.answer);
    return result;
  },
  fixStrategy: 'auto',
};

/** P54: IMAGE-STATUS-MISMATCH — imageStatus 与实际图片标签不匹配 */
const IMAGE_STATUS_MISMATCH: AnomalyPattern = {
  id: 'P54-IMAGE-STATUS-MISMATCH',
  name: 'imageStatus与实际图片不匹配',
  description: 'imageStatus 字段为 "no_image" 但题干或解析中包含 <img> 标签或 markdown 图片引用，或者 imageStatus 为 "has_image" 但实际无图片引用。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    const hasImgTag = /<img[^>]+src="[^"]+"/.test(text) || /!\[.*?\]\([^)]+\)/.test(text);
    const hasRelatedImages = (q.relatedImages as string[] || []).length > 0;
    const hasImage = hasImgTag || hasRelatedImages;
    const status = String(q.imageStatus || '');
    if (hasImage && status === 'no_image') return true;
    if (!hasImage && status === 'has_image') return true;
    return false;
  },
  fix: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '');
    const hasImgTag = /<img[^>]+src="[^"]+"/.test(text) || /!\[.*?\]\([^)]+\)/.test(text);
    const hasRelatedImages = (q.relatedImages as string[] || []).length > 0;
    const hasImage = hasImgTag || hasRelatedImages;
    return { ...q, imageStatus: hasImage ? 'has_image' : 'no_image' };
  },
  fixStrategy: 'auto',
};

/** P55: EXPLANATION-MISALIGNED-EMPTY — 选择题解析为空 */
const EXPLANATION_EMPTY: AnomalyPattern = {
  id: 'P55-EXPLANATION-EMPTY',
  name: '选择题解析为空',
  description: '选择题的 explanation 字段为 null 或空字符串，源数据缺失解析内容。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'choice' && q.type !== 'multi-choice') return false;
    const exp = q.explanation;
    return exp === null || exp === undefined || String(exp).trim() === '';
  },
  fixStrategy: 'manual',
};

/** P56: CHOICE-ANSWER-EMPTY — 选择题答案为空字符串（非 null） */
const CHOICE_ANSWER_EMPTY_STRING: AnomalyPattern = {
  id: 'P56-CHOICE-ANSWER-EMPTY-STRING',
  name: '选择题答案为空字符串',
  description: '选择题的 answer 字段为空字符串 ""（不是 null），数据导入时未填充答案。',
  severity: 'error',
  detect: (q) => {
    if (q.type !== 'choice' && q.type !== 'multi-choice') return false;
    return q.answer === '';
  },
  fixStrategy: 'manual',
};

/** P57: KNOWLEDGE-NODE-VALIDATION — 知识点 ID 不属于已知知识点树 */
const VALID_KNOWLEDGE_NODES = new Set([
  // 数据结构
  'ds-1','ds-1-1','ds-1-1-1','ds-1-1-2','ds-1-1-3','ds-1-1-4','ds-1-1-5','ds-1-1-6',
  'ds-2','ds-2-1','ds-2-2','ds-2-3','ds-2-4',
  'ds-3','ds-3-1','ds-3-2','ds-3-3','ds-3-4','ds-3-5','ds-3-6','ds-3-7','ds-3-8',
  'ds-4','ds-4-1','ds-4-2','ds-4-3','ds-4-4','ds-4-5','ds-4-6','ds-4-7',
  'ds-5','ds-5-1','ds-5-2','ds-5-3',
  'ds-6','ds-6-1','ds-6-2','ds-6-3','ds-6-4','ds-6-5','ds-6-6',
  'ds-7','ds-7-1','ds-7-2',
  // 计算机组成原理
  'co-1','co-1-1','co-1-1-1','co-1-1-2','co-1-1-3',
  'co-2','co-2-1','co-2-2','co-2-3','co-2-4','co-2-5',
  'co-3','co-3-1','co-3-2','co-3-3','co-3-4','co-3-5',
  'co-4','co-4-1','co-4-2','co-4-3','co-4-4',
  'co-5','co-5-1','co-5-2','co-5-2-1','co-5-3','co-5-4','co-5-5','co-5-6','co-5-7',
  'co-6','co-6-1','co-6-2','co-6-3',
  'co-7','co-7-1','co-7-2','co-7-3',
  // 计算机网络
  'cn-1','cn-1-1','cn-1-1-1','cn-1-1-2','cn-1-1-3','cn-1-1-4','cn-1-1-5',
  'cn-2','cn-2-1','cn-2-2','cn-2-3','cn-2-4','cn-2-5',
  'cn-3','cn-3-1','cn-3-2','cn-3-3','cn-3-4','cn-3-5','cn-3-6','cn-3-7','cn-3-8','cn-3-9','cn-3-10','cn-3-11','cn-3-12',
  'cn-4','cn-4-1','cn-4-2','cn-4-3','cn-4-4','cn-4-5','cn-4-6','cn-4-7','cn-4-8','cn-4-9','cn-4-10','cn-4-11','cn-4-12','cn-4-13',
  'cn-5','cn-5-1','cn-5-2','cn-5-3','cn-5-4','cn-5-5','cn-5-6','cn-5-7',
  'cn-6','cn-6-1','cn-6-2','cn-6-3','cn-6-4','cn-6-5','cn-6-6',
  // 操作系统
  'os-1','os-1-1','os-1-1-1','os-1-1-2','os-1-1-3','os-1-1-4','os-1-1-5','os-1-1-6','os-1-1-7',
  'os-2','os-2-1','os-2-2','os-2-3','os-2-4','os-2-5','os-2-6','os-2-7',
  'os-3','os-3-1','os-3-2','os-3-3','os-3-4','os-3-5','os-3-6',
  'os-4','os-4-1','os-4-2','os-4-3','os-4-4','os-4-5','os-4-6','os-4-7','os-4-8',
  'os-5','os-5-1','os-5-2','os-5-3','os-5-4','os-5-5',
]);
const KNOWLEDGE_NODE_VALIDATION: AnomalyPattern = {
  id: 'P57-KNOWLEDGE-VALIDATION',
  name: '知识点ID校验',
  description: 'knowledgeNodeIds 中存在不属于已知知识点树的 ID，可能导致弱项分析和图谱功能异常。',
  severity: 'warning',
  detect: (q) => {
    const ids = q.knowledgeNodeIds as string[] | undefined;
    if (!ids || !Array.isArray(ids) || ids.length === 0) return false;
    return ids.some(id => !VALID_KNOWLEDGE_NODES.has(id));
  },
  fix: (q) => {
    const ids = (q.knowledgeNodeIds as string[]) || [];
    const valid = ids.filter(id => VALID_KNOWLEDGE_NODES.has(id));
    return { ...q, knowledgeNodeIds: valid };
  },
  fixStrategy: 'auto',
};

/** P58: BARE-LATEX-AUTO-FIX — 自动将无 $ 包裹的 LaTeX 命令包裹 $...$ */
const BARE_LATEX_AUTO_FIX: AnomalyPattern = {
  id: 'P58-BARE-LATEX-AUTO-FIX',
  name: '裸LaTeX自动包裹',
  description: 'LaTeX 命令（如 \\log_2、\\mathrm{F}、\\overline{x}）未包裹在 $...$ 中，前端 KaTeX 无法渲染。自动添加 $...$ 包裹。',
  severity: 'warning',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '') + ' ' + String(q.answer || '');
    // 排除已在 $ 内的，检测裸 LaTeX 命令
    const stripped = text.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]+\$/g, '');
    return /(?<!\$)\\mathrm\{|\\textbf\{|\\textit\{|\\log_|\\log\s|\\frac[{\\]|\\sqrt\{|\\overline\{|\\cdot|\\times\b|\\approx\b|\\sum_|\\int_|\\left[\\{]|\\right[\\}]|\\lceil|\\rceil|\\begin\{|\\text\{/.test(stripped);
  },
  fix: (q) => {
    const wrapLatex = (text: string): string => {
      if (!text) return text;
      // 分段处理：只处理 $$...$$ 块外的内容
      const segments = text.split(/(\$\$[\s\S]*?\$\$)/g);
      const latexRe = /(?<!\$)(\\mathrm\{[^}]+\}|\\textbf\{[^}]+\}|\\textit\{[^}]+\}|\\log(?:_\{[^}]+\})?(?:\s|$)|\\frac\{[^}]+\}\{[^}]+\}|\\sqrt\{[^}]+\}|\\overline\{[^}]+\}|\\cdot|\\times|\\approx|\\lceil|\\rceil|\\begin\{[^}]+\}|\\text\{[^}]+\})(?!\$)/g;
      return segments.map((seg) => {
        // 跳过 $$...$$ 块内的内容，只处理块外内容
        if (seg.startsWith('$$') && seg.endsWith('$$')) return seg;
        return seg.replace(latexRe, (match) => {
          if (match.length < 100) return `$${match}$`;
          return match;
        });
      }).join('');
    };
    const result = { ...q };
    if (typeof result.question === 'string') result.question = wrapLatex(result.question);
    if (typeof result.explanation === 'string') result.explanation = wrapLatex(result.explanation);
    if (typeof result.answer === 'string') result.answer = wrapLatex(result.answer);
    return result;
  },
  fixStrategy: 'auto',
};

/** P59: MULTI-CHOICE-DOWNGRADE — 多选题答案仅单字母应降级为单选题 */
const MULTI_CHOICE_DOWNGRADE: AnomalyPattern = {
  id: 'P59-MULTI-CHOICE-DOWNGRADE',
  name: '多选题应降级为单选题',
  description: '题目 type 为 multi-choice 但答案仅含单个字母，不符合多选定义，应降级为 choice。',
  severity: 'warning',
  detect: (q) => {
    if (q.type !== 'multi-choice') return false;
    const answer = String(q.answer || '');
    const letters = answer.replace(/[^A-D]/g, '');
    return letters.length <= 1;
  },
  fix: (q) => {
    return { ...q, type: 'choice' };
  },
  fixStrategy: 'auto',
};

/** P60: CODE-BLOCK-INDENTATION — 代码块缩进校验 */
const CODE_BLOCK_INDENTATION: AnomalyPattern = {
  id: 'P60-CODE-BLOCK-INDENT',
  name: '代码块缩进校验',
  description: 'contentBlocks 中 type=code 的代码块缺少合理缩进，可能因 OCR 解析导致格式丢失。',
  severity: 'info',
  detect: (q) => {
    const blocks = (q.contentBlocks as Record<string, unknown>[]) || [];
    return blocks.some(b => {
      if (b.type !== 'code') return false;
      const code = String(b.code || '');
      if (!code.includes('\n')) return false; // 单行代码无需检查
      // 检查是否所有行都无缩进（非空行）
      const lines = code.split('\n').filter(l => l.trim().length > 0);
      if (lines.length < 2) return false;
      const hasIndent = lines.some(l => /^\s/.test(l));
      return !hasIndent;
    });
  },
  fix: (q) => {
    // 代码块缩进丢失无法自动恢复，标记提示
    return q;
  },
  fixStrategy: 'auto',
};

/** P61: IMAGE-NAMING-CONVENTION — 图片命名应为 img_q{题号}_{序号}.jpg */
const IMAGE_NAMING_CONVENTION: AnomalyPattern = {
  id: 'P61-IMAGE-NAMING-CONVENTION',
  name: '图片命名规范',
  description: '图片文件应使用 img_q{题号}_{序号}.jpg 命名（如 img_q47_1.jpg），便于追溯图片归属。hash 命名（SHA256）无法直接关联题目。',
  severity: 'info',
  detect: (q) => {
    const text = String(q.question || '') + ' ' + String(q.explanation || '') + ' ' + String(q.answer || '');
    const imgs = [...text.matchAll(/src="([^"]+\.(?:jpg|png|gif))"/g)].map(m => m[1]);
    const related = (q.relatedImages as string[]) || [];
    const allPaths = [...imgs, ...related];
    return allPaths.some(p => {
      const name = p!.split('/').pop() || '';
      // hash 名称：64 位 hex（SHA256）
      return /^[a-f0-9]{64}\.jpg$/i.test(name);
    });
  },
  fixStrategy: 'manual',
};

/**
 * 修复 $...$ 内 \mathrm{...} 链中的前缀重复。
 *
 * OCR 常将 \mathrm{MB/s} 拆为 \mathrm{M}\mathrm{B}\mathrm{MB/s}（合起来显示 "MBMB/s"）。
 * 检测：前 N 个 content 拼接后是第 N+1 个的 prefix → 移除前 N 个。
 *
 * 示例: $\mathrm{M}\mathrm{B}\mathrm{MB / s}$ → $\mathrm{MB / s}$
 *        $\mathrm{M}\mathrm{B}\mathrm{MB}\mathrm{s}\mathrm{GB}\mathrm{s}\mathrm{GB/s}$
 *        → $\mathrm{MB}\mathrm{s}\mathrm{GB}\mathrm{s}\mathrm{GB/s}$
 */
function fixMathrmDedup(text: string): string {
  // 迭代直到无变化（一次删除可能暴露新的重复）
  let prev = '';
  let result = text;
  while (result !== prev) {
    prev = result;
    result = result.replace(/\$[^$]+\$/g, (block: string) =>
      block.replace(/(?:\\mathrm\{[^}]*\}\s*){2,}/g, (chain: string) => {
        const contents: string[] = [];
        const re = /\\mathrm\{([^}]*)\}/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(chain)) !== null) {
          contents.push(m[1]!);
        }
        if (contents.length < 2) return chain;

        for (let k = 1; k < contents.length; k++) {
          const prefix = contents.slice(0, k).join('');
          if (contents[k]!.startsWith(prefix)) {
            const suffix = contents.slice(k);
            return suffix.map(c => `\\mathrm{${c}}`).join('');
          }
        }
        return chain;
      })
    );
  }
  return result;
}

/** P62: \mathrm 链前缀重复 */
const MATHRM_CHAIN_DEDUP: AnomalyPattern = {
  id: 'P62-MATHRM-CHAIN-DEDUP',
  name: '数学模式mathrm链前缀重复',
  description: 'OCR 将 \\mathrm{MB/s} 拆为 \\mathrm{M}\\mathrm{B}\\mathrm{MB/s}，导致渲染重复。修复：移除重复前缀。',
  severity: 'warning',
  detect: (q) => {
    const text = [q.question, q.explanation, q.answer].filter(Boolean).join(' ');
    const blocks = text.match(/\$[^$]+\$/g) || [];
    for (const block of blocks) {
      const contents: string[] = [];
      const re = /\\mathrm\{([^}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(block)) !== null) {
        contents.push(m[1]!);
      }
      if (contents.length < 3) continue;
      for (let k = 1; k < contents.length; k++) {
        const prefix = contents.slice(0, k).join('');
        if (contents[k]!.startsWith(prefix)) return true;
      }
    }
    return false;
  },
  fix: (q) => {
    const result = { ...q };
    for (const field of ['question', 'explanation', 'answer'] as const) {
      if (typeof result[field] === 'string') {
        result[field] = fixMathrmDedup(result[field] as string);
      }
    }
    return result;
  },
  fixStrategy: 'auto',
};

export const ALL_PATTERNS: AnomalyPattern[] = [
  MISSING_OPTIONS,
  MISSING_ANSWER,
  OPTION_A_IN_QUESTION,
  HTML_TABLE_IN_BLOCKS,
  MERMAID_IN_BLOCKS,
  ESSAY_NO_ANSWER,
  EXTRA_WHITESPACE,
  ADJACENT_TEXT_BLOCKS,
  ANSWER_WITH_OPTION_PREFIX,
  NON_CHOICE_HAS_OPTIONS,
  ID_PREFIX_MISMATCH,
  EXAM_INSTRUCTIONS_AS_QUESTION,
  OPTIONS_EMBEDDED_IN_QUESTION,
  WRONG_QUESTION_TYPE,
  ENGLISH_OPTIONS_NO_PERIOD,
  QUESTION_TOO_SHORT,
  DUPLICATE_QUESTION_ID,
  EXPLANATION_MISMATCH,
  MERGED_OPTIONS,
  ESSAY_ANSWER_SAME_AS_EXPLANATION,
  OCR_ERROR_PATTERNS,
  KATEX_EXTRA_SPACES,
  CHOICE_ANSWER_NULL,
  EXPLANATION_RAW_HTML,
  LATEX_OCR_GARBAGE,
  LATEX_DOUBLE_ESCAPED,
  BARE_LATEX_OUTSIDE_DELIMITERS,
  LATEX_SPACED_NUMBERS,
  MULTI_IMAGE_MISSING,
  IMAGE_MISMATCH,
  CROSS_PAGE_TEXT_MERGE,
  PSEUDO_TABLE_REBUILD,
  LATEX_ENVIRONMENT_COMPLETE,
  MULTI_CHOICE_INFERENCE,
  IMAGE_INTEGRITY_VALIDATION,
  UNICODE_PUA_MAPPING,
  QUESTION_FIELD_CONTAMINATION,
  LATEX_FLOOR_CEILING,
  LATEX_TEXT_COMMAND,
  IMAGE_STATUS_MISMATCH,
  EXPLANATION_EMPTY,
  CHOICE_ANSWER_EMPTY_STRING,
  KNOWLEDGE_NODE_VALIDATION,
  BARE_LATEX_AUTO_FIX,
  MULTI_CHOICE_DOWNGRADE,
  CODE_BLOCK_INDENTATION,
  MATHRM_CHAIN_DEDUP,
  IMAGE_NAMING_CONVENTION,
];

export interface AnomalyReport {
  questionId: string;
  questionIndex: number;
  patterns: string[];
  severity: Severity;
  details: string;
}

/**
 * 对单道题目运行所有 Pattern 检测
 */
export function detectAnomalies(
  q: Record<string, unknown>,
  index: number,
  _existing?: Record<string, unknown>,
): AnomalyReport | null {
  const matched: string[] = [];
  let maxSeverity: Severity = 'info';

  for (const pattern of ALL_PATTERNS) {
    if (pattern.detect(q, index)) {
      matched.push(pattern.id);
      if (pattern.severity === 'error') maxSeverity = 'error';
      else if (pattern.severity === 'warning' && maxSeverity !== 'error') maxSeverity = 'warning';
    }
  }

  if (matched.length === 0) return null;

  return {
    questionId: String(q.id || `index-${index}`),
    questionIndex: index,
    patterns: matched,
    severity: maxSeverity,
    details: matched
      .map(pid => ALL_PATTERNS.find(p => p.id === pid)?.description || pid)
      .join('; '),
  };
}

/**
 * 对单道题目应用所有自动修复
 */
export function applyAutoFixes(
  q: Record<string, unknown>,
  existing?: Record<string, unknown>,
): Record<string, unknown> {
  let result = { ...q };

  for (const pattern of ALL_PATTERNS) {
    if (pattern.fix && (pattern.fixStrategy === 'auto' || pattern.fixStrategy === 'merge-existing')) {
      if (pattern.detect(result, 0)) {
        result = pattern.fix(result, existing);
      }
    }
  }

  return result;
}

// ──────────────────── 批量处理函数 ────────────────────

/**
 * 检测重复 ID（需批量处理，非单题检测）
 */
export function detectDuplicateIds(
  questions: Record<string, unknown>[],
): { id: string; indices: number[] }[] {
  const idMap = new Map<string, number[]>();
  for (let i = 0; i < questions.length; i++) {
    const id = String(questions[i]!.id || '');
    if (!id) continue;
    const indices = idMap.get(id) || [];
    indices.push(i);
    idMap.set(id, indices);
  }
  const duplicates: { id: string; indices: number[] }[] = [];
  for (const [id, indices] of idMap) {
    if (indices.length > 1) {
      duplicates.push({ id, indices });
    }
  }
  return duplicates;
}

/**
 * 批量处理整个试卷：检测异常 + 自动修复 + 生成报告
 * 这是集成的入口函数，无需额外脚本。
 */
export function processExamBatch(
  questions: Record<string, unknown>[],
  existingQuestions?: Record<string, unknown>[],
): {
  processed: Record<string, unknown>[];
  reports: AnomalyReport[];
  duplicateIds: { id: string; indices: number[] }[];
  stats: {
    total: number;
    fixed: number;
    needsReview: number;
    anomalyCount: number;
    errorCount: number;
    warningCount: number;
  };
} {
  const processed: Record<string, unknown>[] = [];
  const reports: AnomalyReport[] = [];

  for (let i = 0; i < questions.length; i++) {
    let q = questions[i]!;

    // 查找 existing 中对应的题目
    const existing = existingQuestions?.find(
      eq => String(eq.id).endsWith(String(q.id || '').replace(/^mineru-\d{4}-/, ''))
    );

    // 应用自动修复
    q = applyAutoFixes(q, existing);

    // 检测剩余异常
    const report = detectAnomalies(q, i, existing);
    if (report) reports.push(report);

    processed.push(q);
  }

  // 批量检测重复 ID
  const duplicateIds = detectDuplicateIds(processed);

  // 统计
  const fixed = questions.filter((q, i) =>
    JSON.stringify(q) !== JSON.stringify(processed[i])
  ).length;
  const needsReview = processed.filter(q => q.status === 'needs_review').length;
  const errorCount = reports.filter(r => r.severity === 'error').length;
  const warningCount = reports.filter(r => r.severity === 'warning').length;

  return {
    processed,
    reports,
    duplicateIds,
    stats: {
      total: questions.length,
      fixed,
      needsReview,
      anomalyCount: reports.length,
      errorCount,
      warningCount,
    },
  };
}

// ========== 图片资产完整性检测 ==========
// 背景：2013 卷导入时图片整体错位（每题各挂了别人的图，文件名与题号却一致），
// detectImageMismatch 的"多题共用一图"规则抓不到该模式，这里补三类检测。

export interface ImageAssetAnomaly {
  /** missing-figure: 题干提及图但无任何图片; orphan-file: 素材目录中无人引用的文件; duplicate-content: 不同文件名内容相同 */
  type: 'missing-figure' | 'orphan-file' | 'duplicate-content';
  questionId?: string;
  detail: string;
}

/** 题干提及图的常见措辞（含"如下无向图/如下电路图"等"如下 X 图"变体） */
const FIGURE_MENTION_RE = /如\s*下\s*[^，。；\s]{0,6}图|下\s*图\s*所示|如\s*图|题\s*\d+\s*图/;

/**
 * 检测题干提及"如下图/下图所示"但既无内嵌 <img> 也无 relatedImages 的题
 * （图片在导入/清洗时丢失，如 2013-008 的无向图）
 */
export function detectMissingFigures(questions: Record<string, unknown>[]): ImageAssetAnomaly[] {
  const anomalies: ImageAssetAnomaly[] = [];
  for (const q of questions) {
    const text = String(q.question ?? '');
    const relatedImages = (q.relatedImages as string[]) ?? [];
    const hasImage = text.includes('<img') || relatedImages.length > 0;
    if (FIGURE_MENTION_RE.test(text) && !hasImage) {
      anomalies.push({
        type: 'missing-figure',
        questionId: String(q.id ?? ''),
        detail: '题干提及图但无任何图片，疑似导入时图片丢失',
      });
    }
  }
  return anomalies;
}

/**
 * 从题目各文本字段（题干/答案/解析/relatedImages）收集引用的图片文件名（不含路径）
 */
export function collectReferencedImageFiles(questions: Record<string, unknown>[]): Set<string> {
  const referenced = new Set<string>();
  for (const q of questions) {
    const texts = [String(q.question ?? ''), String(q.answer ?? ''), String(q.explanation ?? '')];
    for (const img of (q.relatedImages as string[]) ?? []) texts.push(String(img));
    for (const text of texts) {
      for (const m of text.matchAll(/\/data\/exams\/[^/\\]+\/imgs\/([^"')\s<>]+)/g)) {
        referenced.add(m[1]!);
      }
    }
  }
  return referenced;
}

/** 素材目录中无人引用的文件（孤儿文件） */
export function findOrphanImageFiles(dirFiles: string[], referencedFiles: Set<string>): string[] {
  return dirFiles.filter(f => !referencedFiles.has(f));
}

/**
 * 不同文件名但内容相同（md5 相同）的被引用文件 → 疑似导入错位产生的冗余副本
 * @param hashes 被引用文件名 → 内容 md5
 */
export function detectDuplicateImageContent(hashes: Map<string, string>): ImageAssetAnomaly[] {
  const byHash = new Map<string, string[]>();
  for (const [file, hash] of hashes) {
    const list = byHash.get(hash) ?? [];
    list.push(file);
    byHash.set(hash, list);
  }
  const anomalies: ImageAssetAnomaly[] = [];
  for (const [hash, files] of byHash) {
    if (files.length > 1) {
      anomalies.push({
        type: 'duplicate-content',
        detail: `以下文件内容相同（md5 ${hash.slice(0, 8)}…）：${files.join(', ')}；若均被引用说明导入时图片错位`,
      });
    }
  }
  return anomalies;
}
