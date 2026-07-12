import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle, Sparkles, BookOpen, ExternalLink, AlertTriangle, RefreshCw, Target } from 'lucide-react';
import 'katex/dist/katex.min.css';
import { BlockMath } from 'react-katex';
import type { PracticeQuestion, AiExplanation, ContentBlock, ErrorGeneTag, AnswerBehaviorSignals } from '../types';
import { useQuestionNoteStore } from '../store/useQuestionNoteStore';
import { useAuthStore } from '../store/useAuthStore';
import { QuestionNoteEditor } from './QuestionNoteEditor';
import { checkMultiChoice, checkSingleChoice, isMultiChoice } from '@/utils/answerCheck';
import { renderMathHtml } from '@/utils/mathHtml';
import { ScoreDisplay } from './ScoreDisplay';
import { useScoringStore } from '@/store/useScoringStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { getSimilarQuestions } from '@/services/similarQuestionService';

interface PracticeCardProps {
  question: PracticeQuestion;
  onAnswer: (questionId: string, answer: string, signals?: AnswerBehaviorSignals) => void;
  isAnswered?: boolean;
  userAnswer?: string;
  hidePassage?: boolean;
  aiExplanation?: AiExplanation | null;
  isExplanationLoading?: boolean;
  onRequestExplanation?: () => void;
  onRefreshExplanation?: () => void;
  /** 流程子状态：submitted 时播放动画，reviewing 时展示解析 */
  flowPhase?: 'idle' | 'submitted' | 'reviewing';
  /** 最近一次提交的正确性 */
  lastSubmitCorrect?: boolean | null;
  /** 从 submitted 跳到 reviewing 的回调（点击遮罩或超时触发） */
  onAdvanceToReviewing?: () => void;
  /** 考试模式：隐藏对错反馈、解析、难度等 */
  isExamMode?: boolean;
  /** 错题重做模式下，该题的历史错因基因（复发预警用） */
  recurrenceGenes?: ErrorGeneTag[];
  /** 点击练习同类题回调 */
  onPracticeSimilar?: (q: PracticeQuestion) => void;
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
  'translation': '翻译题',
  'writing': '写作题',
  'match': '匹配题',
};

// 错因基因分类中文标签（复发预警用）
const ERROR_GENE_LABEL: Record<string, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '概念混淆',
  'misreading': '审题不清',
  'careless': '粗心大意',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
};

// 渲染单个内容块
function BlockRenderer({ block, imageDir, onImageClick }: { block: ContentBlock; imageDir?: string; onImageClick?: (src: string) => void }) {
  switch (block.type) {
    case 'text':
      return <p className="text-body-md-medium leading-relaxed" style={{ color: 'var(--color-ink)' }} dangerouslySetInnerHTML={{ __html: renderMathHtml(block.text) }} />;
    case 'image': {
      const src = block.src.startsWith('http') || block.src.startsWith('/') 
        ? block.src 
        : `${imageDir || ''}/${block.src}`.replace(/\/\//g, '/');
      return (
        <div className="my-3 flex justify-center">
          <img src={src} alt={block.alt || '题目配图'} className="rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm img-zoomable" style={{ maxWidth: '480px', maxHeight: '60vh', objectFit: 'contain' }} onClick={() => onImageClick?.(src)} />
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

export function PracticeCard({ question, onAnswer, isAnswered, userAnswer, hidePassage, aiExplanation, isExplanationLoading, onRequestExplanation, onRefreshExplanation, flowPhase, lastSubmitCorrect, onAdvanceToReviewing, isExamMode, recurrenceGenes, onPracticeSimilar }: PracticeCardProps) {
  const [similarQuestions, setSimilarQuestions] = useState<PracticeQuestion[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [selected, setSelected] = useState<string>(userAnswer || '');
  const [pendingOption, setPendingOption] = useState<string | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLetterRef = useRef<string | null>(null);
  const pendingQidRef = useRef<string | null>(null);
  const [multiSelected, setMultiSelected] = useState<Set<string>>(
    new Set(userAnswer ? userAnswer.split(',').map(s => s.trim()) : [])
  );
  const [showNote, setShowNote] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [textAnswer, setTextAnswer] = useState(userAnswer || '');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const navigate = useNavigate();
  const { notes, loadNote } = useQuestionNoteStore();
  const hasNote = notes.has(question.id);
  const isAdmin = useAuthStore(s => s.currentUser?.role === 'admin');
  const scoring = useScoringStore(s => s.scoring[question.id] ?? false);
  const scoreResult = useScoringStore(s => s.scoreResults[question.id]);
  const scoreEssay = useScoringStore(s => s.scoreEssay);
  const recordId = usePracticeStore(s => s.results[question.id]?.recordId);
  const isCorrectResult = usePracticeStore(s => s.results[question.id]?.isCorrect);
  const isShortAnswer = ['essay', 'short-answer', 'translation', 'writing'].includes(question.type);

  const questionStartRef = useRef<number>(Date.now());
  const firstActionRef = useRef<number | null>(null);
  const firstOptionRef = useRef<string | null>(null);
  const optionChangeCountRef = useRef<number>(0);
  const signalsCollectedRef = useRef<boolean>(false);
  const onAnswerRef = useRef(onAnswer);
  onAnswerRef.current = onAnswer;

  const collectSignals = useCallback((): AnswerBehaviorSignals => {
    const now = Date.now();
    const responseTimeMs = now - questionStartRef.current;
    const hesitationTimeMs = firstActionRef.current
      ? firstActionRef.current - questionStartRef.current
      : responseTimeMs;
    return {
      responseTimeMs,
      optionChangeCount: optionChangeCountRef.current,
      hesitationTimeMs,
      firstOption: firstOptionRef.current || undefined,
    };
  }, []);

  const flushPending = useCallback(() => {
    if (pendingTimer.current) {
      clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    }
    const letter = pendingLetterRef.current;
    const qid = pendingQidRef.current;
    if (letter && qid && !signalsCollectedRef.current) {
      signalsCollectedRef.current = true;
      setPendingOption(null);
      pendingLetterRef.current = null;
      pendingQidRef.current = null;
      onAnswerRef.current(qid, letter, collectSignals());
    } else {
      pendingLetterRef.current = null;
      pendingQidRef.current = null;
      setPendingOption(null);
    }
  }, [collectSignals]);

  useEffect(() => {
    flushPending();
    questionStartRef.current = Date.now();
    firstActionRef.current = null;
    firstOptionRef.current = null;
    optionChangeCountRef.current = 0;
    signalsCollectedRef.current = false;
    setSelected(userAnswer || '');
    setMultiSelected(new Set(userAnswer ? userAnswer.split(',').map(s => s.trim()) : []));
    setTextAnswer(userAnswer || '');
  }, [question.id, userAnswer, flushPending]);

  const submitWithSignals = useCallback((answer: string) => {
    if (signalsCollectedRef.current) return;
    signalsCollectedRef.current = true;
    if (pendingTimer.current) {
      clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    }
    pendingLetterRef.current = null;
    pendingQidRef.current = null;
    setPendingOption(null);
    onAnswerRef.current(question.id, answer, collectSignals());
  }, [question.id, collectSignals]);

  const recordOptionAction = useCallback((letter: string) => {
    if (firstActionRef.current === null) {
      firstActionRef.current = Date.now();
      firstOptionRef.current = letter;
    } else {
      optionChangeCountRef.current += 1;
    }
  }, []);

  useEffect(() => {
    if (!isAnswered || isExamMode) {
      setSimilarQuestions([]);
      return;
    }
    if (isCorrectResult === true) {
      setSimilarQuestions([]);
      return;
    }
    if (isShortAnswer && !scoreResult) {
      setSimilarQuestions([]);
      return;
    }

    let cancelled = false;
    setSimilarLoading(true);
    getSimilarQuestions(question, { limit: 3, excludeAnswered: false })
      .then(qs => {
        if (!cancelled) {
          setSimilarQuestions(qs.slice(0, 3));
          setSimilarLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setSimilarLoading(false);
      });
    return () => { cancelled = true; };
  }, [question, isAnswered, isExamMode, isCorrectResult, isShortAnswer, scoreResult]);

  useEffect(() => {
    loadNote(question.id);
  }, [question.id, loadNote]);

  const multi = isMultiChoice(question);

  const handleSingleSelect = (option: string) => {
    if (isAnswered || signalsCollectedRef.current) return;
    const letter = option.charAt(0);
    recordOptionAction(letter);

    if (isExamMode) {
      setSelected(letter);
      submitWithSignals(letter);
      return;
    }

    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    setSelected(letter);
    setPendingOption(letter);
    pendingLetterRef.current = letter;
    pendingQidRef.current = question.id;
    pendingTimer.current = setTimeout(() => {
      pendingTimer.current = null;
      submitWithSignals(letter);
    }, 300);
  };

  useEffect(() => {
    return () => {
      flushPending();
    };
  }, [flushPending]);

  const handleMultiSelect = (option: string) => {
    if (isAnswered) return;
    const letter = option.charAt(0);
    recordOptionAction(letter);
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
    submitWithSignals(answer);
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
  const typeLabel = (() => {
    // 英语真题：按 section 字段显示具体题型名称
    const section = question.section || '';
    if (section.includes('Use of English')) return '完形填空';
    if (section.includes('Reading Comprehension Part A')) return '阅读理解';
    if (section.includes('Reading Comprehension Part B')) return '新题型';
    if (section.includes('Translation')) return '翻译题';
    if (section.includes('Writing')) return '写作题';
    return TYPE_LABEL[question.type] || '选择题';
  })();

  const animClass = flowPhase === 'submitted' && !isExamMode
    ? (lastSubmitCorrect ? 'anim-flash-correct' : 'anim-flash-wrong')
    : '';

  const handleImageClick = (src: string) => {
    setZoomedImage(src);
  };

  const handleCloseZoom = () => {
    setZoomedImage(null);
  };

  return (
    <div className={`card-base !p-6 relative overflow-visible ${animClass}`} onClick={flowPhase === 'submitted' ? onAdvanceToReviewing : undefined}>
      {/* submitted 状态下结果徽章覆盖层（考试模式下隐藏） */}
      {flowPhase === 'submitted' && !isExamMode && (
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
        {!isExamMode && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-caption-bold" style={diffStyle}>
            {difficultyLabel}
          </span>
        )}
        {!isExamMode && question.sourceLabel && (
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>{question.sourceLabel}</span>
        )}
        <span className="text-caption ml-auto" style={{ color: 'var(--color-steel)' }}>{typeLabel}</span>
      </div>

      {!hidePassage && question.passage && (
        <div className="mb-6 p-4 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50">
          <div className="text-caption-bold mb-2 flex items-center gap-2" style={{ color: 'var(--color-steel)' }}>
            <BookOpen size={14} />
            <span>{question.section || 'Reading Passage'}</span>
          </div>
          <div 
            className="text-body-md leading-relaxed"
            style={{ 
              color: 'var(--color-ink)', 
              maxHeight: '60vh', 
              overflowY: 'auto',
              whiteSpace: 'pre-line'
            }}
            dangerouslySetInnerHTML={{ __html: question.passageHtml || renderMathHtml(question.passage) }}
          />
        </div>
      )}

      <div className="mb-5 space-y-2" style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}>
        {(() => {
          const blocks = question.contentBlocks;
          const isEssay = question.type === 'essay' || question.type === 'translation' || question.type === 'writing';
          const hasRelatedImages = question.relatedImages && question.relatedImages.length > 0;
          const renderRelatedImages = () => hasRelatedImages && question.relatedImages!.map((src, idx) => (
            <div key={`rel-img-${idx}`} className="my-3 flex justify-center">
              <img src={src} alt="题目配图" className="rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm img-zoomable" style={{ maxWidth: '480px', maxHeight: '60vh', objectFit: 'contain' }} onClick={() => handleImageClick(src)} />
            </div>
          ));

          if (blocks && blocks.length > 0) {
            // 简答题：将图片放在题目文本和小问之间
            if (isEssay && (hasRelatedImages || blocks.some(b => b.type === 'image'))) {
              // 找到第一个小问标记在 contentBlocks 中的位置
              const subQPattern = /\n\s*(?:[（(]\s*\d+\s*[)）]|\d+\s*[）).、])\s*[^\n]/m;
              let splitIdx = -1;
              let splitOffset = -1;
              for (let i = 0; i < blocks.length; i++) {
                const b = blocks[i];
                if (b.type === 'text') {
                  const m = subQPattern.exec(b.text);
                  if (m) {
                    splitIdx = i;
                    splitOffset = m.index + (m[0].startsWith('\n') ? 1 : 0);
                    break;
                  }
                }
              }
              // 构建分割后的 blocks 数组
              const imageBlocks: typeof blocks = [];
              const textBefore: typeof blocks = [];
              const subQBlocks: typeof blocks = [];
              for (let i = 0; i < blocks.length; i++) {
                const b = blocks[i];
                if (i < splitIdx || (i === splitIdx && splitOffset < 0)) {
                  // 分割点之前的块
                  if (b.type === 'image') imageBlocks.push(b);
                  else textBefore.push(b);
                } else if (i === splitIdx && splitOffset >= 0 && b.type === 'text') {
                  // 包含小问标记的文本块 → 拆分
                  const beforeText = b.text.slice(0, splitOffset).trim();
                  const afterText = b.text.slice(splitOffset).trim();
                  if (beforeText) textBefore.push({ type: 'text', text: beforeText });
                  if (afterText) subQBlocks.push({ type: 'text', text: afterText });
                } else {
                  // 分割点之后的块
                  subQBlocks.push(b);
                }
              }
              if (splitIdx > 0 || (splitIdx === 0 && splitOffset > 0)) {
                // 简答题分割布局：题干 → contentBlock图片 → relatedImages → 小问
                // relatedImages 在此渲染，下方不再重复
                return (
                  <>
                    {textBefore.map((block, idx) => (
                      <BlockRenderer key={`pre-${idx}`} block={block} imageDir={question.imageDir} onImageClick={handleImageClick} />
                    ))}
                    {imageBlocks.map((block, idx) => (
                      <BlockRenderer key={`img-${idx}`} block={block} imageDir={question.imageDir} onImageClick={handleImageClick} />
                    ))}
                    {renderRelatedImages()}
                    {subQBlocks.map((block, idx) => (
                      <BlockRenderer key={`sub-${idx}`} block={block} imageDir={question.imageDir} onImageClick={handleImageClick} />
                    ))}
                  </>
                );
              }
            }
            // 默认渲染：所有 contentBlocks 按原序 + relatedImages
            return (
              <>
                {blocks.map((block, idx) => (
                  <BlockRenderer key={idx} block={block} imageDir={question.imageDir} onImageClick={handleImageClick} />
                ))}
                {renderRelatedImages()}
              </>
            );
          }
          // 无 contentBlocks 时走纯文本路径 + relatedImages
          return (
            <>
              <div
                className="text-body-md-medium leading-relaxed"
                style={{ color: 'var(--color-ink)' }}
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.question) }}
              />
              {renderRelatedImages()}
            </>
          );
        })()}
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
            let borderColor = 'var(--color-hairline-soft)';
            let bgColor = 'transparent';
            let textColor = 'var(--color-ink)';

            if (isExamMode) {
              if (!isAnswered) {
                if (multi && isMultiSelected) {
                  borderColor = 'var(--color-primary)';
                  bgColor = 'var(--card-tint-lavender)';
                  textColor = 'var(--color-ink)';
                } else if (!multi && letter === selected) {
                  borderColor = 'var(--color-primary)';
                  bgColor = 'var(--card-tint-lavender)';
                  textColor = 'var(--color-ink)';
                }
              }
            } else if (isAnswered) {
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
                data-option-letter={letter}
                onClick={() => multi ? handleMultiSelect(opt) : handleSingleSelect(opt)}
                className={`w-full flex items-center gap-3 p-3 rounded-md border transition-all text-left ${!multi && pendingOption === letter ? 'option-pending' : ''}`}
                style={{
                  borderColor,
                  backgroundColor: bgColor,
                  color: textColor,
                  cursor: isAnswered ? 'default' : 'pointer',
                }}
              >
                <span className="w-6 h-6 rounded-sm flex items-center justify-center text-caption-bold shrink-0"
                  style={{
                    backgroundColor: isExamMode
                      ? (multi
                        ? (isMultiSelected ? 'var(--color-primary)' : 'var(--color-hairline-soft)')
                        : (letter === selected ? 'var(--color-primary)' : 'var(--color-hairline-soft)'))
                      : isAnswered
                        ? (multi
                          ? (question.answer.split(',').map(s => s.trim()).includes(letter) ? 'var(--color-success)' : (userAnswer || '').split(',').map(s => s.trim()).includes(letter) ? 'var(--color-error)' : 'var(--color-hairline-soft)')
                          : (letter === question.answer ? 'var(--color-success)' : letter === userAnswer && !isCorrect ? 'var(--color-error)' : 'var(--color-hairline-soft)'))
                        : (multi
                          ? (isMultiSelected ? 'var(--color-primary)' : 'var(--color-hairline-soft)')
                          : (letter === selected ? 'var(--color-primary)' : 'var(--color-hairline-soft)')),
                    color: (isExamMode && ((multi && isMultiSelected) || letter === selected)) || (!isExamMode && isAnswered && ((multi && question.answer.split(',').map(s => s.trim()).includes(letter)) || letter === question.answer)) || (!isExamMode && !isAnswered && ((multi && isMultiSelected) || letter === selected)) ? 'var(--color-on-dark)' : 'var(--color-slate)',
                  }}
                >
                  {letter}
                </span>
                <span className="text-body-sm" dangerouslySetInnerHTML={{ __html: renderMathHtml(opt.substring(2)) }} />
                {!isExamMode && isAnswered && (multi
                  ? question.answer.split(',').map(s => s.trim()).includes(letter) && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                  : letter === question.answer && <CheckCircle size={16} style={{ color: 'var(--color-success)' }} className="ml-auto shrink-0" />
                )}
                {!isExamMode && isAnswered && (multi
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
          data-multi-submit
          onClick={handleMultiSubmit}
          className="btn-primary w-full !justify-center mt-3"
        >
          提交选择 ({multiSelected.size} 项)
        </button>
      )}

      {question.type === 'fill-blank' && !isAnswered && (
        <div className="mt-4">
          <input
            type="text"
            value={textAnswer}
            onChange={(e) => {
              if (firstActionRef.current === null) {
                firstActionRef.current = Date.now();
              }
              setTextAnswer(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && textAnswer.trim()) {
                e.preventDefault();
                submitWithSignals(textAnswer.trim());
              }
            }}
            onFocus={() => {
              if (firstActionRef.current === null) {
                firstActionRef.current = Date.now();
              }
            }}
            placeholder="请输入答案（支持数学公式，如 4e^2、O(nlogn)）…"
            className="w-full rounded-md border px-3 py-2.5 text-body-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            style={{
              borderColor: 'var(--color-hairline-soft)',
              backgroundColor: 'var(--color-bg)',
              color: 'var(--color-ink)',
              fontFamily: 'inherit',
            }}
            autoFocus
          />
          <button
            onClick={() => {
              if (textAnswer.trim()) {
                submitWithSignals(textAnswer.trim());
              }
            }}
            disabled={!textAnswer.trim()}
            className="btn-primary w-full mt-3"
          >
            提交答案
          </button>
        </div>
      )}

      {(question.type === 'essay' || question.type === 'short-answer' || question.type === 'translation' || question.type === 'writing') && !isAnswered && (
        <div className="mt-4">
          <textarea
            value={textAnswer}
            onChange={(e) => {
              if (firstActionRef.current === null) {
                firstActionRef.current = Date.now();
              }
              setTextAnswer(e.target.value);
            }}
            onFocus={() => {
              if (firstActionRef.current === null) {
                firstActionRef.current = Date.now();
              }
            }}
            placeholder="请输入你的答案…"
            className="w-full min-h-[120px] rounded-md border p-3 text-body-sm resize-y focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            style={{
              borderColor: 'var(--color-hairline-soft)',
              backgroundColor: 'var(--color-bg)',
              color: 'var(--color-ink)',
              fontFamily: 'inherit',
            }}
          />
          <button
            onClick={() => {
              if (textAnswer.trim()) {
                submitWithSignals(textAnswer.trim());
              }
            }}
            disabled={!textAnswer.trim()}
            className="btn-primary w-full mt-3"
          >
            提交答案
          </button>
        </div>
      )}

      {isAnswered && flowPhase !== 'submitted' && (
        <>
          {isExamMode && question.answer && question.type !== 'fill-blank' && (
            <div className="mt-4 p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-mint)', border: '1px solid var(--card-tint-mint)' }}>
              <p className="text-caption-bold mb-1" style={{ color: 'var(--color-success)' }}>正确答案</p>
              <div className="text-body-sm leading-relaxed" style={{ color: 'var(--color-ink)' }} dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }} />
            </div>
          )}
          {question.type === 'fill-blank' && question.answer && (
            <div className="mt-4 p-3 rounded-md" style={{ backgroundColor: isCorrect === false ? 'var(--card-tint-rose)' : 'var(--card-tint-mint)', border: `1px solid ${isCorrect === false ? 'var(--color-error)' : 'var(--color-success)'}` }}>
              <p className="text-caption-bold mb-1" style={{ color: isCorrect === false ? 'var(--color-error)' : 'var(--color-success)' }}>
                {isCorrect === false ? '正确答案' : '回答正确 ✓'}
              </p>
              {isCorrect === false && (
                <div className="text-body-sm leading-relaxed" style={{ color: 'var(--color-ink)' }} dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }} />
              )}
            </div>
          )}

          {(question.type === 'fill-blank' || question.type === 'essay' || question.type === 'short-answer' || question.type === 'translation' || question.type === 'writing') && userAnswer && (
            <div className="mt-4 p-4 rounded-md" style={{ backgroundColor: 'var(--color-hairline-soft)', border: '1px solid var(--color-hairline)' }}>
              <p className="text-caption-bold mb-1" style={{ color: 'var(--color-steel)' }}>我的答案</p>
              <div className="text-body-sm leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--color-ink)' }}>
                {userAnswer}
              </div>
            </div>
          )}

          {/* AI 评分：简答题提交后展示评分按钮，评分完成展示分数（考试模式也允许，AI 评分不泄露正确答案） */}
          {isShortAnswer && (
            <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-hairline-soft)' }}>
              {!scoreResult ? (
                <button
                  onClick={() => {
                    if (recordId) scoreEssay(question, userAnswer || '', recordId);
                  }}
                  disabled={scoring || !recordId}
                  className="btn-primary w-full"
                >
                  {scoring ? '评分中...' : 'AI 评分'}
                </button>
              ) : (
                <ScoreDisplay
                  score={scoreResult.score}
                  maxScore={scoreResult.maxScore}
                  subScores={scoreResult.subScores}
                />
              )}
            </div>
          )}

          {question.referenceAnswer && (question.type === 'translation' || question.type === 'writing') && userAnswer && (
            <div className="mt-4 p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-mint)', border: '1px solid var(--card-tint-mint)' }}>
              <p className="text-caption-bold mb-1" style={{ color: 'var(--color-success)' }}>
                {question.type === 'translation' ? '参考译文' : '参考范文'}
              </p>
              <div className="text-body-sm leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--color-ink)' }}>
                {question.referenceAnswer}
              </div>
            </div>
          )}

          {question.explanation && (question.type === 'translation' || question.type === 'writing') && (
            <details className="mt-4 rounded-md" style={{ border: `1px solid var(--card-tint-sky)` }}>
              <summary className="p-3 cursor-pointer text-caption-bold select-none" style={{ color: 'var(--color-link-blue)', backgroundColor: 'var(--card-tint-sky)' }}>
                查看解析
              </summary>
              <div className="p-4" style={{ backgroundColor: 'var(--card-tint-sky)' }}>
                <div
                  className="text-body-sm leading-relaxed"
                  style={{ color: 'var(--color-ink)' }}
                  dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
                />
              </div>
            </details>
          )}

          {question.explanation && question.type !== 'translation' && question.type !== 'writing' && (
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

          {/* 错因复发预警：错题重做又答错时，展示历史错因基因 */}
          {!isCorrect && !isExamMode && recurrenceGenes && recurrenceGenes.length > 0 && (
            <div
              className="mt-3 p-3 rounded-lg border animate-slide-down"
              style={{
                backgroundColor: 'var(--card-tint-rose)',
                borderColor: 'var(--color-error)',
              }}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle size={15} style={{ color: 'var(--color-error)' }} />
                <span className="text-caption-bold" style={{ color: 'var(--color-error)' }}>
                  这道题你已累计错 {recurrenceGenes.length} 次
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {Array.from(new Set(recurrenceGenes.map(g => g.category))).map((cat) => (
                  <span
                    key={cat}
                    className="text-micro px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-error)' }}
                  >
                    {ERROR_GENE_LABEL[cat] || cat}
                  </span>
                ))}
              </div>
              {recurrenceGenes[0]?.reason && (
                <p className="text-caption mb-2" style={{ color: 'var(--color-ink)' }}>
                  上次错因：{recurrenceGenes[0].reason}
                </p>
              )}
            </div>
          )}

          {!isCorrect && (!isExamMode || isAdmin) && (
            <div className="mt-3">
              {isExplanationLoading ? (
                <div className="p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)' }}>
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                    <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 正在生成解析</p>
                  </div>
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '80%' }} />
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '60%' }} />
                    <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '70%' }} />
                  </div>
                  <p className="text-caption mt-2" style={{ color: 'var(--color-steel)' }}>正在针对你的错误生成个性化解析...</p>
                </div>
              ) : aiExplanation ? (
                <div className="p-4 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)', border: '1px solid var(--card-tint-sky)' }}>
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                    <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 解析</p>
                    <span className="text-micro" style={{ color: 'var(--color-steel)' }}>针对你的错误生成</span>
                    {onRefreshExplanation && (
                      <button
                        onClick={onRefreshExplanation}
                        className="ml-auto flex items-center gap-1 text-micro px-2 py-1 rounded transition-colors hover:opacity-70"
                        style={{ color: 'var(--color-steel)' }}
                        title="重新生成解析"
                      >
                        <RefreshCw size={12} />
                        刷新
                      </button>
                    )}
                  </div>
                  <div
                    className="text-body-sm leading-relaxed whitespace-pre-wrap"
                    style={{ color: 'var(--color-ink)' }}
                    dangerouslySetInnerHTML={{ __html: renderMathHtml(aiExplanation.explanation) }}
                  />
                  {aiExplanation.sources && aiExplanation.sources.length > 0 && (
                    <div className="mt-3 pt-3 border-t" style={{ borderColor: 'var(--color-hairline-soft)' }}>
                      <div className="flex items-center gap-1 mb-1">
                        <BookOpen size={11} style={{ color: 'var(--color-steel)' }} />
                        <p className="text-micro" style={{ color: 'var(--color-steel)' }}>来源引用</p>
                      </div>
                      <ul className="space-y-0.5">
                        {aiExplanation.sources.map((src, i) => (
                          <li key={i} className="text-micro pl-3" style={{ color: 'var(--color-steel)' }}>• {src}</li>
                        ))}
                      </ul>
                    </div>
                  )}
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

      {/* 查看解析按钮（考试模式下隐藏，管理员始终可见） */}
      {!isAnswered && (!isExamMode || isAdmin) && (
        <button
          onClick={() => setShowAnswer(!showAnswer)}
          className="w-full flex items-center justify-center gap-2 py-2 mt-3 rounded-md text-caption transition-all"
          style={{
            backgroundColor: showAnswer ? 'var(--card-tint-lavender)' : 'var(--color-hairline-soft)',
            color: showAnswer ? 'var(--color-primary)' : 'var(--color-steel)',
          }}
        >
          <BookOpen size={13} />
          {showAnswer ? '收起解析' : '查看解析'}
        </button>
      )}

      {showAnswer && !isAnswered && (!isExamMode || isAdmin) && (
        <div className="mt-3 space-y-2">
          {question.answer && (
            <div className="p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-mint)', border: '1px solid var(--card-tint-mint)' }}>
              <p className="text-caption-bold mb-1" style={{ color: 'var(--color-success)' }}>正确答案</p>
              <div className="text-body-sm leading-relaxed" style={{ color: 'var(--color-ink)' }} dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }} />
            </div>
          )}
          {question.explanation && (
            <div className="p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)', border: '1px solid var(--card-tint-sky)' }}>
              <p className="text-caption-bold mb-1" style={{ color: 'var(--color-link-blue)' }}>解析</p>
              <div
                className="text-body-sm leading-relaxed"
                style={{ color: 'var(--color-ink)' }}
                dangerouslySetInnerHTML={{ __html: renderMathHtml(question.explanation) }}
              />
            </div>
          )}
          {/* AI 解析（查看解析视图） */}
          {isExplanationLoading ? (
            <div className="p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)' }}>
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 正在生成解析</p>
              </div>
              <div className="space-y-2 animate-pulse">
                <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '80%' }} />
                <div className="h-3 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', width: '60%' }} />
              </div>
            </div>
          ) : aiExplanation ? (
            <div className="p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-sky)', border: '1px solid var(--card-tint-sky)' }}>
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={14} style={{ color: 'var(--color-link-blue)' }} />
                <p className="text-caption-bold" style={{ color: 'var(--color-link-blue)' }}>AI 解析</p>
                {onRefreshExplanation && (
                  <button
                    onClick={onRefreshExplanation}
                    className="ml-auto flex items-center gap-1 text-micro px-2 py-1 rounded transition-colors hover:opacity-70"
                    style={{ color: 'var(--color-steel)' }}
                    title="重新生成解析"
                  >
                    <RefreshCw size={12} />
                    刷新
                  </button>
                )}
              </div>
              <div
                className="text-body-sm leading-relaxed whitespace-pre-wrap"
                style={{ color: 'var(--color-ink)' }}
                dangerouslySetInnerHTML={{ __html: renderMathHtml(aiExplanation.explanation) }}
              />
              {aiExplanation.sources && aiExplanation.sources.length > 0 && (
                <div className="mt-2 pt-2 border-t" style={{ borderColor: 'var(--color-hairline-soft)' }}>
                  <div className="flex items-center gap-1 mb-1">
                    <BookOpen size={11} style={{ color: 'var(--color-steel)' }} />
                    <p className="text-micro" style={{ color: 'var(--color-steel)' }}>来源引用</p>
                  </div>
                  <ul className="space-y-0.5">
                    {aiExplanation.sources.map((src, i) => (
                      <li key={i} className="text-micro pl-3" style={{ color: 'var(--color-steel)' }}>• {src}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : !question.explanation && onRequestExplanation ? (
            <button
              onClick={onRequestExplanation}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-md text-caption-bold transition-all hover:scale-[1.01]"
              style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
            >
              <Sparkles size={14} />
              生成 AI 解析
            </button>
          ) : null}
        </div>
      )}

      {/* 同类题推荐（答错题时展示） */}
      {isAnswered && flowPhase === 'reviewing' && !isExamMode && (similarLoading || similarQuestions.length > 0) && (() => {
        const isGradedWrong = isCorrectResult === false;
        const isUngradedShortAnswer = isShortAnswer && !scoreResult;
        const shouldShow = isGradedWrong && !isUngradedShortAnswer;
        if (!shouldShow) return null;
        return (
          <div className="mt-4 p-4 rounded-lg" style={{ backgroundColor: 'var(--card-tint-lavender)', border: '1px solid var(--card-tint-lavender)' }}>
            <div className="flex items-center gap-2 mb-3">
              <Target size={15} style={{ color: 'var(--color-primary)' }} />
              <p className="text-caption-bold" style={{ color: 'var(--color-primary)' }}>同类题推荐</p>
              <span className="text-micro" style={{ color: 'var(--color-steel)' }}>巩固薄弱知识点</span>
            </div>
            {similarLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-10 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
                <div className="h-10 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
                <div className="h-10 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
              </div>
            ) : similarQuestions.length > 0 ? (
              <div className="space-y-2">
                {similarQuestions.map((sq, i) => (
                  <button
                    key={sq.id}
                    onClick={() => onPracticeSimilar?.(sq)}
                    className="w-full text-left p-2.5 rounded-md transition-all hover:scale-[1.01] flex items-start gap-2 group"
                    style={{ backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-hairline-soft)' }}
                  >
                    <span className="shrink-0 w-5 h-5 rounded-sm flex items-center justify-center text-micro-bold mt-0.5" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-on-dark)' }}>
                      {i + 1}
                    </span>
                    <span className="flex-1 text-body-sm line-clamp-2 leading-snug" style={{ color: 'var(--color-ink)' }}
                      dangerouslySetInnerHTML={{ __html: renderMathHtml(sq.question.substring(0, 120) + (sq.question.length > 120 ? '...' : '')) }}
                    />
                    <span className="text-micro shrink-0 mt-0.5 px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-steel)' }}>
                      {TYPE_LABEL[sq.type] || sq.type}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>暂无同类题推荐</p>
            )}
          </div>
        );
      })()}

      {/* PDF 教材溯源链接（考试模式下隐藏） */}
      {isAnswered && flowPhase !== 'submitted' && !isExamMode && question.pdfMaterialId && question.pdfPage && (
        <button
          onClick={() => navigate(`/materials/${question.pdfMaterialId}?page=${question.pdfPage}`)}
          className="w-full flex items-center justify-center gap-2 py-2 mt-3 rounded-md text-caption transition-all hover:scale-[1.01]"
          style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
        >
          <ExternalLink size={14} />
          查看教材第 {question.pdfPage} 页
        </button>
      )}

      {/* 笔记按钮（考试模式下隐藏） */}
      {isAnswered && flowPhase !== 'submitted' && !isExamMode && (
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

      {/* 图片放大模态框 */}
      {zoomedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm" onClick={handleCloseZoom}>
          <div className="relative max-w-[90vw] max-h-[90vh] p-2">
            <img src={zoomedImage} alt="放大查看" className="rounded-lg shadow-2xl" style={{ maxWidth: '90vw', maxHeight: '85vh', objectFit: 'contain' }} />
            <button
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white transition-colors"
              onClick={handleCloseZoom}
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
