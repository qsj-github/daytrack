import { useState, useEffect } from 'react';
import { CheckCircle, XCircle, Sparkles, BookOpen, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import 'katex/dist/katex.min.css';
import { BlockMath } from 'react-katex';
import katex from 'katex';
import type { PracticeQuestion, AiExplanation, ContentBlock } from '../types';
import { useQuestionNoteStore } from '../store/useQuestionNoteStore';
import { QuestionNoteEditor } from './QuestionNoteEditor';
import { checkMultiChoice, checkSingleChoice, isMultiChoice } from '@/utils/answerCheck';

/**
 * 将含 $..$ / $$..$$ 的文本渲染为 HTML（行内/块级公式用 KaTeX）。
 * 白名单策略保护安全 HTML 标签，其余一律转义：
 * - <img> 图片标签
 * - <pre>/<code> 代码块
 * - <table>/<thead>/<tbody>/<tr>/<th>/<td> 表格
 * - <br>/<hr>
 */
function renderMathHtml(text: string): string {
  if (!text) return '';

  let html = text;

  // ── Step 0: 标准化 img 标签 ──
  html = html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_, src) => {
    return `<img src="${src}" style="max-width:100%;border-radius:8px;margin:8px 0" />`;
  });
  html = html.replace(/<br\s*\/?>/gi, '\n');

  // ── Step 1: 用占位符保护白名单标签（pre/code/img/table），防止转义破坏 ──
  const preserved: string[] = [];
  const preserve = (tagHtml: string) => {
    preserved.push(tagHtml);
    return `%%PRESERVED_${preserved.length - 1}%%`;
  };

  // 保护 <pre>...</pre> 代码块
  html = html.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) =>
    preserve(`<pre class="p-3 overflow-x-auto text-sm font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200">${inner}</pre>`)
  );
  // 保护 <code>...</code> 行内代码
  html = html.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) =>
    preserve(`<code class="px-1.5 py-0.5 rounded text-sm font-mono bg-gray-100 dark:bg-gray-800 text-pink-600 dark:text-pink-400">${inner}</code>`)
  );
  // 保护 <img> 标签
  html = html.replace(/<img\s+[^>]*\/?>/gi, (match) => preserve(match));
  // 保护 <table>...</table> 完整表格
  html = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, inner) =>
    preserve(`<div class="my-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800"><table class="w-full text-left border-collapse text-sm">${inner}</table></div>`)
  );
  // 保护 text-align:center 的 div
  html = html.replace(/<div[^>]*style=["'][^"']*text-align\s*:\s*center[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (_, content) =>
    preserve(`<div style="text-align:center">${content.trim()}</div>`)
  );

  // ── Step 2: 剥除其余 HTML 标签 ──
  html = html.replace(/<\/?(?:div|p|span|font|strong|b|i|em|u|center|a|ul|ol|li|h[1-6])[^>]*>/gi, '');

  // ── Step 3: HTML 转义（占位符保护的内容不受影响）──
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // ── Step 4: 恢复白名单标签 ──
  preserved.forEach((tag, i) => {
    html = html.replace(`%%PRESERVED_${i}%%`, tag);
  });

  // ── Step 5: KaTeX 公式渲染 ──
  if (html.includes('$')) {
    // $$...$$ 块级公式
    html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, latex) => {
      try {
        return `<div style="text-align:center;margin:8px 0;overflow-x:auto">${katex.renderToString(latex.trim(), { displayMode: true, throwOnError: false, trust: true })}</div>`;
      } catch { return `$$${latex}$$`; }
    });
    // $...$ 行内公式
    html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (_, latex) => {
      try {
        return katex.renderToString(latex.trim(), { displayMode: false, throwOnError: false, trust: true });
      } catch { return `$${latex}$`; }
    });
  }

  // ── Step 6: 换行 ──
  html = html.replace(/\n/g, '<br/>');
  return html;
}

interface PracticeCardProps {
  question: PracticeQuestion;
  onAnswer: (questionId: string, answer: string) => void;
  isAnswered?: boolean;
  userAnswer?: string;
  aiExplanation?: AiExplanation | null;
  isExplanationLoading?: boolean;
  onRequestExplanation?: () => void;
  /** 流程子状态：submitted 时播放动画，reviewing 时展示解析 */
  flowPhase?: 'idle' | 'submitted' | 'reviewing';
  /** 最近一次提交的正确性 */
  lastSubmitCorrect?: boolean | null;
  /** 从 submitted 跳到 reviewing 的回调（点击遮罩或超时触发） */
  onAdvanceToReviewing?: () => void;
}

const TYPE_LABEL: Record<string, string> = {
  'single-choice': '单选题',
  'multi-choice': '多选题',
  'choice': '选择题',
  'judgment': '判断题',
  'fill-blank': '填空题',
  'short-answer': '简答题',
  'essay': '论述题',
  'reading-comp': '阅读理解',
  'math-problem': '计算题',
};

// 渲染单个内容块
function BlockRenderer({ block, imageDir }: { block: ContentBlock; imageDir?: string }) {
  switch (block.type) {
    case 'text':
      return <p className="text-body-md-medium leading-relaxed" style={{ color: 'var(--color-ink)' }} dangerouslySetInnerHTML={{ __html: renderMathHtml(block.text) }} />;
    case 'image': {
      const src = block.src.startsWith('http') || block.src.startsWith('/') 
        ? block.src 
        : `${imageDir || ''}/${block.src}`.replace(/\/\//g, '/');
      return (
        <div className="my-3 flex justify-center">
          <img src={src} alt={block.alt || '题目配图'} className="max-w-full rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm" style={{ maxHeight: '300px' }} />
        </div>
      );
    }
    case 'table':
      return (
        <div className="my-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-800">
                {block.headers.map((h, i) => (
                  <th key={i} className="px-4 py-2 font-bold text-gray-700 dark:text-gray-300">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className="border-b border-gray-100 dark:border-gray-800 last:border-0 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                  {row.map((cell, j) => (
                    <td key={j} className="px-4 py-2 text-gray-600 dark:text-gray-400">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'code':
      return (
        <div className="my-3 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
          <div className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-[10px] font-mono text-gray-500 uppercase">{block.language}</div>
          <pre className="p-3 overflow-x-auto text-sm font-mono text-gray-800 dark:text-gray-200">
            <code>{block.code}</code>
          </pre>
        </div>
      );
    case 'math':
      return (
        <div className="my-3 flex justify-center overflow-x-auto py-2">
          <BlockMath math={block.latex} />
        </div>
      );
    default:
      return null;
  }
}

export function PracticeCard({ question, onAnswer, isAnswered, userAnswer, aiExplanation, isExplanationLoading, onRequestExplanation, flowPhase, lastSubmitCorrect, onAdvanceToReviewing }: PracticeCardProps) {
  const [selected, setSelected] = useState<string>(userAnswer || '');
  const [multiSelected, setMultiSelected] = useState<Set<string>>(
    new Set(userAnswer ? userAnswer.split(',').map(s => s.trim()) : [])
  );
  const [showNote, setShowNote] = useState(false);
  const navigate = useNavigate();
  const { notes, loadNote } = useQuestionNoteStore();
  const hasNote = notes.has(question.id);

  useEffect(() => {
    loadNote(question.id);
  }, [question.id]);

  const multi = isMultiChoice(question);

  const handleSingleSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    setSelected(letter);
    onAnswer(question.id, letter);
  };

  const handleMultiSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    const next = new Set(multiSelected);
    if (next.has(letter)) {
      next.delete(letter);
    } else {
      next.add(letter);
    }
    setMultiSelected(next);
  };

  const handleMultiSubmit = () => {
    if (isAnswered || multiSelected.size === 0) return;
    const answer = [...multiSelected].sort().join(',');
    onAnswer(question.id, answer);
  };

  const isCorrect = isAnswered && (multi
    ? checkMultiChoice(userAnswer || '', question.answer)
    : checkSingleChoice(userAnswer || '', question.answer)
  );

  const diffStyle = question.difficulty === 'easy'
    ? { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }
    : question.difficulty === 'medium'
      ? { backgroundColor: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' }
      : { backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' };
  const difficultyLabel = question.difficulty === 'easy' ? '简单' : question.difficulty === 'medium' ? '中等' : '困难';
  const typeLabel = TYPE_LABEL[question.type] || '选择题';

  const animClass = flowPhase === 'submitted'
    ? (lastSubmitCorrect ? 'anim-flash-correct' : 'anim-flash-wrong')
    : '';

  return (
    <div className={`card-base !p-6 relative overflow-hidden ${animClass}`} onClick={flowPhase === 'submitted' ? onAdvanceToReviewing : undefined}>
      {/* submitted 状态下结果徽章覆盖层 */}
      {flowPhase === 'submitted' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 pointer-events-none" style={{ backgroundColor: lastSubmitCorrect ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)' }}>
          <div className="anim-icon-pop">
            {lastSubmitCorrect
              ? <CheckCircle size={56} strokeWidth={2.5} style={{ color: 'var(--color-success)' }} />
              : <XCircle size={56} strokeWidth={2.5} style={{ color: 'var(--color-error)' }} />
            }
          </div>
          <div className="anim-result-badge mt-3 px-4 py-1.5 rounded-full text-sm font-bold"
            style={{
              backgroundColor: lastSubmitCorrect ? 'var(--color-success)' : 'var(--color-error)',
              color: 'var(--color-on-dark)',
            }}
          >
            {lastSubmitCorrect ? '回答正确' : '回答错误'}
          </div>
          <p className="anim-result-badge text-caption mt-2" style={{ color: 'var(--color-steel)', animationDelay: '0.15s' }}>点击继续</p>
        </div>
      )}

      <div className="flex items-center gap-2 mb-4">
        <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={diffStyle}>
          {difficultyLabel}
        </span>
        {question.sourceLabel && (
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{question.sourceLabel}</span>
        )}
        <span className="text-caption ml-auto" style={{ color: 'var(--color-steel)' }}>{typeLabel}</span>
      </div>

      <div className="mb-5 space-y-2" style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}>
        {question.contentBlocks && question.contentBlocks.length > 0 ? (
          question.contentBlocks.map((block, idx) => (
            <BlockRenderer key={idx} block={block} imageDir={question.imageDir} />
          ))
        ) : (
          <div
            className="text-body-md-medium leading-relaxed"
            style={{ color: 'var(--color-ink)' }}
            dangerouslySetInnerHTML={{ __html: renderMathHtml(question.question) }}
          />
        )}
        {/* 渲染 relatedImages 中的图片 */}
        {question.relatedImages && question.relatedImages.length > 0 && (
          question.relatedImages.map((src, idx) => (
            <div key={`rel-img-${idx}`} className="my-3 flex justify-center">
              <img src={src} alt="题目配图" className="max-w-full rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm" style={{ maxHeight: '300px' }} />
            </div>
          ))
        )}
        {/* 数据质量警告 */}
        {question.status === 'needs_review' && (
          <div className="mt-3 px-3 py-2 rounded-lg text-sm" style={{ background: 'var(--color-warning-bg, #fff3cd)', color: 'var(--color-warning-text, #856404)', border: '1px solid var(--color-warning-border, #ffc107)' }}>
            ⚠️ 本题数据可能存在问题（题干异常/选项缺失/文本截断），请结合原卷核实。
          </div>
        )}
      </div>

      {question.options && question.options.length > 0 && (
        <div className="space-y-2">
          {question.options.map((opt) => {
            const letter = opt.charAt(0);
            const isMultiSelected = multiSelected.has(letter);
            let borderColor = 'var(--color-hairline)';
            let bgColor = 'transparent';
            let textColor = 'var(--color-ink)';

            if (isAnswered) {
              if (multi) {
                const correctLetters = question.answer.split(',').map(s => s.trim());
                const userLetters = (userAnswer || '').split(',').map(s => s.trim());
                const isInCorrect = correctLetters.includes(letter);
                const isInUser = userLetters.includes(letter);
                if (isInCorrect) {
                  borderColor = 'var(--color-success)';
                  bgColor = 'var(--card-tint-mint)';
                  textColor = 'var(--color-ink)';
                } else if (isInUser && !isInCorrect) {
                  borderColor = 'var(--color-error)';
                  bgColor = 'var(--card-tint-rose)';
                  textColor = 'var(--color-ink)';
                }
              } else {
                if (letter === question.answer) {
                  borderColor = 'var(--color-success)';
                  bgColor = 'var(--card-tint-mint)';
                  textColor = 'var(--color-ink)';
                } else if (letter === userAnswer && !isCorrect) {
                  borderColor = 'var(--color-error)';
                  bgColor = 'var(--card-tint-rose)';
                  textColor = 'var(--color-ink)';
                }
              }
            } else if (multi && isMultiSelected) {
              borderColor = 'var(--color-primary)';
              bgColor = 'var(--card-tint-lavender)';
              textColor = 'var(--color-ink)';
            } else if (!multi && letter === selected) {
              borderColor = 'var(--color-primary)';
              bgColor = 'var(--card-tint-lavender)';
              textColor = 'var(--color-ink)';
            }

            return (
              <button
                key={letter}
                onClick={() => multi ? handleMultiSelect(opt) : handleSingleSelect(opt)}
                className="w-full flex items-center gap-3 p-3 rounded-md border transition-all text-left"
                style={{
                  borderColor,
                  backgroundColor: bgColor,
                  color: textColor,
                  cursor: isAnswered ? 'default' : 'pointer',
                }}
              >
                <span className="w-6 h-6 rounded-sm flex items-center justify-center text-caption-bold shrink-0"
                  style={{
                    backgroundColor: isAnswered
                      ? (multi
                        ? (question.answer.split(',').map(s => s.trim()).includes(letter) ? 'var(--color-success)' : (userAnswer || '').split(',').map(s => s.trim()).includes(letter) ? 'var(--color-error)' : 'var(--color-hairline)')
                        : (letter === question.answer ? 'var(--color-success)' : letter === userAnswer && !isCorrect ? 'var(--color-error)' : 'var(--color-hairline)'))
                      : (multi
                        ? (isMultiSelected ? 'var(--color-primary)' : 'var(--color-hairline)')
                        : (letter === selected ? 'var(--color-primary)' : 'var(--color-hairline)')),
                    color: (isAnswered && ((multi && question.answer.split(',').map(s => s.trim()).includes(letter)) || letter === question.answer)) || (!isAnswered && ((multi && isMultiSelected) || letter === selected)) ? 'var(--color-on-dark)' : 'var(--color-slate)',
                  }}
                >
                  {letter}
                </span>
                <span className="text-body-sm" dangerouslySetInnerHTML={{ __html: renderMathHtml(opt.substring(2)) }} />
                {isAnswered && (multi
                  ? question.answer.split(',').map(s => s.trim()).includes(letter) && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                  : letter === question.answer && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                )}
                {isAnswered && (multi
                  ? (userAnswer || '').split(',').map(s => s.trim()).includes(letter) && !question.answer.split(',').map(s => s.trim()).includes(letter) && <XCircle size={16} style={{ color: 'var(--color-error)' }} className="ml-auto shrink-0" />
                  : letter === userAnswer && !isCorrect && <XCircle size={16} style={{ color: 'var(--color-error)' }} className="ml-auto shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {multi && !isAnswered && multiSelected.size > 0 && (
        <button
          onClick={handleMultiSubmit}
          className="btn-primary w-full !justify-center mt-3"
        >
          提交选择 ({multiSelected.size} 项)
        </button>
      )}

      {isAnswered && flowPhase !== 'submitted' && (
        <>
          {question.explanation && (
            <div
              className="mt-4 p-4 rounded-md"
              style={{
                backgroundColor: isCorrect ? 'var(--card-tint-mint)' : 'var(--card-tint-sky)',
                border: `1px solid ${isCorrect ? 'var(--card-tint-mint)' : 'var(--card-tint-sky)'}`,
              }}
            >
              <p className="text-caption-bold mb-1" style={{ color: isCorrect ? 'var(--color-success)' : 'var(--color-link-blue)' }}>
                解析
              </p>
              <div
                className="text-body-sm leading-relaxed"
                style={{ color: 'var(--color-ink)' }}
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
              />
            </div>
          )}

          {!isCorrect && (
            <div className="mt-3">
              {isExplanationLoading ? (
                <div className="p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)' }}>
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                    <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 正在生成解析</p>
                  </div>
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '80%' }} />
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '60%' }} />
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline)', width: '70%' }} />
                  </div>
                  <p className="text-caption mt-2" style={{ color: 'var(--color-steel)' }}>正在针对你的错误生成个性化解析...</p>
                </div>
              ) : aiExplanation ? (
                <div className="p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)', border: '1px solid var(--card-tint-sky)' }}>
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                    <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 解析</p>
                    <span className="text-micro" style={{ color: 'var(--color-steel)' }}>针对你的错误生成</span>
                  </div>
                  <div
                    className="text-body-sm leading-relaxed whitespace-pre-wrap"
                    style={{ color: 'var(--color-ink)' }}
                    dangerouslySetInnerHTML={{ __html: renderMathHtml(aiExplanation.explanation) }}
                  />
                </div>
              ) : (
                <button
                  onClick={onRequestExplanation}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-caption-bold transition-all hover:scale-[1.02]"
                  style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
                >
                  <Sparkles size={14} />
                  AI 深度解析
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* PDF 教材溯源链接 */}
      {isAnswered && flowPhase !== 'submitted' && question.pdfMaterialId && question.pdfPage && (
        <button
          onClick={() => navigate(`/materials/${question.pdfMaterialId}?page=${question.pdfPage}`)}
          className="w-full flex items-center justify-center gap-2 py-2 mt-3 rounded-md text-caption transition-all hover:scale-[1.01]"
          style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
        >
          <ExternalLink size={14} />
          查看教材第 {question.pdfPage} 页
        </button>
      )}

      {/* 笔记按钮 */}
      {isAnswered && flowPhase !== 'submitted' && (
        <button
          onClick={() => setShowNote(!showNote)}
          className="w-full flex items-center justify-center gap-2 py-2 mt-3 rounded-md text-caption transition-all"
          style={{
            backgroundColor: hasNote ? 'var(--card-tint-lavender)' : 'var(--color-hairline-soft)',
            color: hasNote ? 'var(--color-primary)' : 'var(--color-steel)',
          }}
        >
          <BookOpen size={13} />
          {hasNote ? '查看/编辑笔记' : '添加笔记'}
        </button>
      )}

      {showNote && (
        <QuestionNoteEditor questionId={question.id} onClose={() => setShowNote(false)} />
      )}
    </div>
  );
}
