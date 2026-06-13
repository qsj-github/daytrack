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
 * 同时安全处理原始 HTML 标签：
 * - 保留 <img>（提取 src 渲染图片）
 * - 保留 <br> / <br/>
 * - 其余 HTML 标签剥除，只保留文本内容
 */
function renderMathHtml(text: string): string {
  if (!text) return '';

  // Step 1: 处理原始 HTML 标签（在转义之前）
  let html = text;
  // 保留 <img> → 提取 src/alt 重建安全 img 标签
  html = html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_, src) => {
    return `<img src="${src}" style="max-width:100%;border-radius:8px;margin:8px 0" />`;
  });
  // 保留 <br> / <br/>
  html = html.replace(/<br\s*\/?>/gi, '\n');
  // 对含 text-align:center 的 div，用占位符保留居中意图
  const centerBlocks: string[] = [];
  html = html.replace(/<div[^>]*style=["'][^"']*text-align\s*:\s*center[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (_, content) => {
    const idx = centerBlocks.length;
    centerBlocks.push(content.trim());
    return `%%CENTER_BLOCK_${idx}%%`;
  });
  // 剥除其他 HTML 标签，只保留内容
  html = html.replace(/<\/?(?:div|p|span|font|strong|b|i|em|u|center|table|tr|td|th|thead|tbody|h[1-6])[^>]*>/gi, '');
  // 恢复居中块
  centerBlocks.forEach((content, idx) => {
    html = html.replace(`%%CENTER_BLOCK_${idx}%%`, `<div style="text-align:center">${content}</div>`);
  });

  // Step 2: 如果不含 $ 公式符号，直接返回（已处理完 HTML）
  if (!html.includes('$')) {
    return html.replace(/\n/g, '<br/>');
  }

  // Step 3: HTML 转义（防 XSS），保留 $ 用于公式解析
  // 已经处理完 HTML 标签，现在转义剩余的 < >
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // Step 4: 处理 $$...$$ 块级公式
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, latex) => {
    try {
      return `<div style="text-align:center;margin:8px 0;overflow-x:auto">${katex.renderToString(latex.trim(), { displayMode: true, throwOnError: false, trust: true })}</div>`;
    } catch { return `$$${latex}$$`; }
  });
  // Step 5: 处理 $...$ 行内公式
  html = html.replace(/\$((?!\$)[\s\S]*?)\$/g, (_, latex) => {
    try {
      return katex.renderToString(latex.trim(), { displayMode: false, throwOnError: false, trust: true });
    } catch { return `$${latex}$`; }
  });
  // Step 6: 换行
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

export function PracticeCard({ question, onAnswer, isAnswered, userAnswer, aiExplanation, isExplanationLoading, onRequestExplanation }: PracticeCardProps) {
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

  return (
    <div className="card-base !p-6">
      <div className="flex items-center gap-2 mb-4">
        <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={diffStyle}>
          {difficultyLabel}
        </span>
        {question.sourceLabel && (
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{question.sourceLabel}</span>
        )}
        <span className="text-caption ml-auto" style={{ color: 'var(--color-steel)' }}>{typeLabel}</span>
      </div>

      <div className="mb-5 space-y-2">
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

      {isAnswered && (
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
      {isAnswered && question.pdfMaterialId && question.pdfPage && (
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
      {isAnswered && (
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
