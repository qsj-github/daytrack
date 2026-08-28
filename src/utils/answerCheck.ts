import type { PracticeQuestion } from '@/types';

/** 标准化答案：去空格、转大写 */
export function normalizeAnswer(ans: string): string {
  return ans.replace(/\s+/g, '').toUpperCase();
}

const LATEX_REPLACEMENTS: [RegExp, string][] = [
  [/\\mathrm\{([^}]+)\}/g, '$1'],
  [/\\text\{([^}]+)\}/g, '$1'],
  [/\\boldsymbol\{([^}]+)\}/g, '$1'],
  [/\\operatorname\{([^}]+)\}/g, '$1'],
  [/\\,/g, ''],
  [/\\;/g, ''],
  [/\\!/g, ''],
  [/\\:/g, ''],
  [/\\enspace/g, ''],
  [/\\quad/g, ''],
  [/\\qquad/g, ''],
  [/\\hspace\{[^}]*\}/g, ''],
  [/\\left/g, ''],
  [/\\right/g, ''],
  [/\\big/g, ''],
  [/\\Big/g, ''],
  [/\\times/g, '*'],
  [/\\cdot/g, '*'],
  [/\\div/g, '/'],
  [/\\pm/g, '+-'],
  [/\\mp/g, '-+'],
  [/\\geq/g, '>='],
  [/\\leq/g, '<='],
  [/\\ge(?![a-zA-Z])/g, '>='],
  [/\\le(?![a-zA-Z])/g, '<='],
  [/\\neq/g, '!='],
  [/\\ne/g, '!='],
  [/\\approx/g, '~'],
  [/\\equiv/g, '='],
  [/\\infty/g, 'inf'],
  [/\\partial/g, 'd'],
  [/\\nabla/g, 'nabla'],
  [/\\sqrt/g, 'sqrt'],
  [/\\sum/g, 'sum'],
  [/\\prod/g, 'prod'],
  [/\\int/g, 'int'],
  [/\\frac/g, ''],
  [/\\log/g, 'log'],
  [/\\lg/g, 'lg'],
  [/\\ln/g, 'ln'],
  [/\\exp/g, 'exp'],
  [/\\sin/g, 'sin'],
  [/\\cos/g, 'cos'],
  [/\\tan/g, 'tan'],
  [/\\cot/g, 'cot'],
  [/\\sec/g, 'sec'],
  [/\\csc/g, 'csc'],
  [/\\arcsin/g, 'arcsin'],
  [/\\arccos/g, 'arccos'],
  [/\\arctan/g, 'arctan'],
  [/\\max/g, 'max'],
  [/\\min/g, 'min'],
  [/\\gcd/g, 'gcd'],
  [/\\lim/g, 'lim'],
  [/\\sup/g, 'sup'],
  [/\\inf/g, 'inf'],
  [/\\det/g, 'det'],
  [/\\arg/g, 'arg'],
  [/\\dim/g, 'dim'],
  [/\\ker/g, 'ker'],
  [/\\deg/g, 'deg'],
  [/\\pi/g, 'pi'],
  [/\\alpha/g, 'alpha'],
  [/\\beta/g, 'beta'],
  [/\\gamma/g, 'gamma'],
  [/\\theta/g, 'theta'],
  [/\\lambda/g, 'lambda'],
  [/\\mu/g, 'mu'],
  [/\\sigma/g, 'sigma'],
  [/\\varphi/g, 'phi'],
  [/\\phi/g, 'phi'],
  [/\\varepsilon/g, 'epsilon'],
  [/\\epsilon/g, 'epsilon'],
  [/\\Delta/g, 'delta'],
  [/\\delta/g, 'delta'],
  [/\\Omega/g, 'omega'],
  [/\\omega/g, 'omega'],
  [/\\eta/g, 'eta'],
  [/\\zeta/g, 'zeta'],
  [/\\xi/g, 'xi'],
  [/\\rho/g, 'rho'],
  [/\\tau/g, 'tau'],
  [/\\chi/g, 'chi'],
  [/\\psi/g, 'psi'],
];

export function normalizeFillBlankAnswer(raw: string): string {
  if (!raw) return '';
  let s = raw.trim();
  s = s.replace(/\$\$/g, '$');
  while (s.startsWith('$') && s.endsWith('$') && s.length >= 2) {
    s = s.slice(1, -1).trim();
  }
  for (const [pattern, replacement] of LATEX_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  s = s.replace(/\\[a-zA-Z]+/g, '');
  s = s.replace(/[{}_]/g, '');
  s = s.replace(/\s+/g, '');
  s = s.toLowerCase();
  return s;
}

function isNumericString(s: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(s);
}

function numericCloseEnough(a: number, b: number, tolerance = 0.01): boolean {
  if (a === b) return true;
  const denom = Math.max(Math.abs(a), Math.abs(b), 1e-9);
  return Math.abs(a - b) / denom <= tolerance;
}

export function checkFillBlank(userAnswer: string, correctAnswer: string): boolean {
  const userNorm = normalizeFillBlankAnswer(userAnswer);
  if (!userNorm) return false;

  const alternatives = correctAnswer.split('|').map(a => normalizeFillBlankAnswer(a)).filter(Boolean);
  if (alternatives.length === 0) return false;

  for (const alt of alternatives) {
    if (userNorm === alt) return true;
    if (isNumericString(userNorm) && isNumericString(alt)) {
      if (numericCloseEnough(parseFloat(userNorm), parseFloat(alt))) return true;
    }
  }
  return false;
}

/** 单选题判对 */
export function checkSingleChoice(userAnswer: string, correctAnswer: string): boolean {
  return normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);
}

/** 多选题判对（答案逗号分隔，顺序无关） */
export function checkMultiChoice(userAnswer: string, correctAnswer: string): boolean {
  const user = new Set(userAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  const correct = new Set(correctAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  if (user.size !== correct.size) return false;
  for (const u of user) {
    if (!correct.has(u)) return false;
  }
  return true;
}

/** 判断是否多选题 */
export function isMultiChoice(q: PracticeQuestion): boolean {
  return q.type === 'multi-choice' || (!!q.answer && q.answer.includes(','));
}

/** 判断是否选择题类（走字符串比较判分） */
export function isChoiceLike(q: PracticeQuestion): boolean {
  return ['choice', 'multi-choice', 'judgment', 'fill-blank', 'match'].includes(q.type);
}

/** 统一判题入口 */
export function checkAnswer(userAnswer: string, question: PracticeQuestion): boolean {
  if (question.type === 'fill-blank') return checkFillBlank(userAnswer, question.answer);
  // 非选择题类型（essay/short-answer/translation/writing 等）先拒绝，
  // 避免 isMultiChoice 的逗号启发式将其误判为多选
  if (!isChoiceLike(question)) return false;
  if (isMultiChoice(question)) return checkMultiChoice(userAnswer, question.answer);
  if (isChoiceLike(question)) return checkSingleChoice(userAnswer, question.answer);
  return false;
}
