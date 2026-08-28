#!/usr/bin/env npx tsx
/**
 * 408计算机统考 MinerU 试卷导入器
 *
 * 将 MinerU content_list.json 解析为前端 PracticeQuestion 格式。
 * 用法: npx tsx src/data/questions/ExamMineruImporter.ts [year]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ──────────────────── 类型 ────────────────────

interface MineruBlock {
  type: string;
  text?: string;
  text_level?: number;
  text_format?: string;
  list_items?: string[];
  sub_type?: string;
  img_path?: string;
  content?: string;
  code_body?: string;
  table_body?: string;
  bbox?: number[];
  page_idx?: number;
  [key: string]: unknown;
}

interface ExamQuestion {
  id: string;
  type: 'choice' | 'fill-blank' | 'essay';
  question: string;
  options: string[] | null;
  answer: string | string[];
  explanation: string;
  relatedImages: string[];
  subject: string;
  chapter: string;
  difficulty: number;
  imageStatus: string;
}

// ──────────────────── 工具函数 ────────────────────

/** 将 answer 统一为 string（兼容历史 string[] 数据），避免数组拼接出错 */
function answerToStr(ans: string | string[] | undefined): string {
  if (typeof ans === 'string') return ans;
  if (Array.isArray(ans)) return ans.join('');
  return '';
}

// ──────────────────── MinerU 目录映射 ────────────────────

const MINERU_DIRS: Record<number, string | string[]> = {
  2022: ['2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4', '22年解析.pdf-b1b49528-66b9-4d48-8502-0a788c1c0e01'],
  2023: '23年408_23年参考答案_merged.pdf-c4c14eea-6497-47e5-adf1-dcb9372bcf96',
  2024: '24年408_24年参考答案_merged.pdf-acb0214d-89e4-4ca6-aba9-2a57978f0476',
  2025: '25年408_merged.pdf-75db6e25-5133-4ad9-805b-b113070e8174',
};

function findContentListJson(dirPath: string): string | null {
  const files = fs.readdirSync(dirPath);
  const contentList = files.find(f => f.endsWith('_content_list.json') && !f.endsWith('_v2.json') && !f.endsWith('_clean.json'));
  return contentList ? path.join(dirPath, contentList) : null;
}

/** 判断是否为考试说明 */
function isExamInstruction(text: string): boolean {
  return /答题前|考生须在|本试卷|满分\d+分|每小题\d+分/.test(text) && !/\d+\.\s/.test(text);
}

/** 判断是否为分节标题 */
function isSectionHeader(text: string): boolean {
  const t = text.trim();
  return /^[一二三四五六七八九十]+\s*[.．、]\s*(选择题|填空题|解答题|简答题|综合应用题|计算题|证明题)/.test(t) ||
    /^二[、.]?\s*(填空题|综合应用题|简答题)/.test(t) ||
    /^三[、.]?\s*解答题/.test(t) ||
    /^##\s*(数据结构|计算机组成原理|操作系统|计算机网络)/.test(t) ||
    /^数据结构[：:]?\s*$/.test(t) ||
    /^计算机组成原理[：:]?\s*$/.test(t) ||
    /^操作系统[：:]?\s*$/.test(t) ||
    /^计算机网络[：:]?\s*$/.test(t) ||
    /^##\s*大题/.test(t) ||
    /^大题[：:]?\s*$/.test(t);
}

/** 从列表项中提取选项 */
function extractOptionsFromListItems(items: string[]): string[] {
  const options: string[] = [];
  for (const item of items) {
    const m = item.match(/^\(?([A-D])\)?\s*[.．]\s*(.*)/) ||
              item.match(/^\(([A-D])\)\s*(.*)/) ||
              item.match(/^([A-D])\s+(.*)/) ||
              item.match(/^([A-D])([^\s].*)/);
    if (m) options.push(`${m[1]}. ${m[2]!.trim()}`);
  }
  return options;
}

// ──────────────────── 核心解析 ────────────────────

function parseMineruContent(blocks: MineruBlock[], year: number): ExamQuestion[] {
  const questions: ExamQuestion[] = [];
  let currentType: 'choice' | 'fill-blank' | 'essay' = 'choice';
  let inChoiceSection = true;

  // 找到综合题区域的起始位置
  let comprehensiveStartIdx = blocks.length;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.type === 'text' && b.text) {
      if (/##\s*大题|##\s*数据结构|大题[：:]?\s*$|数据结构[：:]?\s*$|简答题[：:]?\s*[第第]|综合应用题/.test(b.text.trim()) ||
          /二[、.]\s*综合应用题/.test(b.text.trim()) ||
          /二[、.]\s*解答题/.test(b.text.trim())) {
        comprehensiveStartIdx = i;
        break;
      }
    }
  }

  // 解析答案区域 — 三个独立map
  const choiceAnswerMap = new Map<number, string>();   // 选择题答案字母
  const essayAnswerMap = new Map<number, string>();     // 大题答案内容
  const explanationMap = new Map<number, string>();     // 解析内容

  // ─── 模式1: 从【参考答案】块中提取 ───
  // 遍历全部块，收集【参考答案】后的答案/解析
  let currentAnswerNum = 0;
  let collectingExplanation = false;

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.type !== 'text' || !b.text) continue;
    const text = b.text.trim();

    // 遇到【参考答案】→ 确定题号 + 提取字母
    if (/【参考答案】/.test(text)) {
      // 提取答案字母（如有）
      const letterMatch = text.match(/【参考答案】\s*([A-D])\s*$/);
      // 往前找题号
      for (let back = i - 1; back >= 0; back--) {
        const prev = blocks[back]!;
        if (prev.type === 'text' && prev.text) {
          const numMatch = prev.text.trim().match(/^(\d+)\s*[.．、（]/);
          if (numMatch) {
            currentAnswerNum = parseInt(numMatch[1]!);
            if (letterMatch) {
              choiceAnswerMap.set(currentAnswerNum, letterMatch[1]!);
            }
            break;
          }
        }
      }
      collectingExplanation = false;
      continue;
    }

    // 遇到【解析】→ 标记开始收集解析
    if (currentAnswerNum > 0 && /【解析】/.test(text)) {
      collectingExplanation = true;
      const afterExp = text.replace(/【解析】\s*/, '').trim();
      if (afterExp) {
        const existing = explanationMap.get(currentAnswerNum) || '';
        explanationMap.set(currentAnswerNum, (existing + '\n' + afterExp).trim());
      }
      continue;
    }

    // 收集内容
    if (currentAnswerNum > 0) {
      // 新题号或分节标题 → 停止（数值比较，避免 10/20 等被 startsWith 误判为 1/2 的延续）
      const numAtStart = text.match(/^(\d+)\s*[.．、（]/);
      if (numAtStart && parseInt(numAtStart[1]!) !== currentAnswerNum) {
        currentAnswerNum = 0;
        collectingExplanation = false;
        continue;
      }
      if (isSectionHeader(text)) {
        currentAnswerNum = 0;
        collectingExplanation = false;
        continue;
      }
      // 收集到对应map
      if (collectingExplanation) {
        const existing = explanationMap.get(currentAnswerNum) || '';
        explanationMap.set(currentAnswerNum, (existing + '\n' + text).trim());
      } else if (!choiceAnswerMap.has(currentAnswerNum)) {
        // 没有字母的【参考答案】→ 收集为大题答案
        const existing = essayAnswerMap.get(currentAnswerNum) || '';
        essayAnswerMap.set(currentAnswerNum, (existing + '\n' + text).trim());
      }
    }
  }

  // ─── 模式2: 从 "XX. 字母。【解析】..." 块中提取 ───
  for (const b of blocks) {
    if (b.type === 'text' && b.text) {
      const m = b.text.trim().match(/^(\d+)\s*[.．]\s*([A-D])\s*[。．]?\s*【解析】/);
      if (m) {
        const num = parseInt(m[1]!);
        if (!choiceAnswerMap.has(num)) {
          choiceAnswerMap.set(num, m[2]!);
        }
      }
    }
  }

  // 解析题目区域
  let i = 0;
  while (i < comprehensiveStartIdx) {
    const block = blocks[i]!;

    // 跳过页眉页脚
    if (block.type === 'footer' || block.type === 'header' || block.type === 'page_number') {
      i++;
      continue;
    }

    // 跳过页眉（微信公众号等）
    if (block.type === 'text' && block.text && /微信公众号|再来一杯柠檬水/.test(block.text)) {
      i++;
      continue;
    }

    // 检测分节标题
    if (block.type === 'text' && block.text && isSectionHeader(block.text)) {
      if (/选择题/.test(block.text)) { inChoiceSection = true; }
      else if (/解答题|计算题|证明题|大题/.test(block.text)) { inChoiceSection = false; }
      i++;
      continue;
    }

    // 检测考试说明
    if (block.type === 'text' && block.text && isExamInstruction(block.text)) {
      i++;
      continue;
    }

    // 处理题目开始（文本块以题号开头）
    if (block.type === 'text' && block.text) {
      const text = block.text.trim();
      const qMatch = text.match(/^(\d+)\s*[.．、]\s*(.*)/s);

      if (qMatch) {
        const num = parseInt(qMatch[1]!);
        const qContent = qMatch[2]!.trim();

        // 确定题型
        if (inChoiceSection) currentType = 'choice';
        else currentType = 'essay';

        // 收集题目内容（可能跨多个块）
        let questionText = qContent;
        let options: string[] = [];
        const relatedImages: string[] = [];
        let explanation = '';

        // 向后查看，收集同一题的内容
        let j = i + 1;
        while (j < comprehensiveStartIdx) {
          const next = blocks[j]!;

          // 遇到新题号则停止
          if (next.type === 'text' && next.text) {
            const nextMatch = next.text.trim().match(/^(\d+)\s*[.．、]/);
            if (nextMatch && parseInt(nextMatch[1]!) !== num) break;

            // 分节标题也停止
            if (isSectionHeader(next.text)) break;
          }

          // 解析/答案标记 - 收集答案
          if (next.type === 'text' && next.text) {
            const ansMatch = next.text.match(/【答案】\s*(.*)/) || next.text.match(/答案[：:]\s*(.*)/);
            if (ansMatch) {
              explanation = ansMatch[1]!.trim();
              // 继续收集后续解析内容
              j++;
              while (j < comprehensiveStartIdx) {
                const nextExp = blocks[j]!;
                if (nextExp.type === 'text' && nextExp.text) {
                  if (nextExp.text.trim().match(/^\d+\s*[.．、]/) || isSectionHeader(nextExp.text)) break;
                  explanation += '\n' + nextExp.text.trim();
                } else if (nextExp.type === 'equation' && nextExp.text) {
                  explanation += '\n' + nextExp.text.trim();
                } else {
                  break;
                }
                j++;
              }
              continue;
            }

            // 解析标记
            const expMatch = next.text.match(/【解析】\s*(.*)/) || next.text.match(/解析[：:]\s*(.*)/);
            if (expMatch) {
              explanation = expMatch[1]!.trim();
              // 继续收集后续解析内容
              j++;
              while (j < comprehensiveStartIdx) {
                const nextExp = blocks[j]!;
                if (nextExp.type === 'text' && nextExp.text) {
                  if (nextExp.text.trim().match(/^\d+\s*[.．、]/) || isSectionHeader(nextExp.text)) break;
                  explanation += '\n' + nextExp.text.trim();
                } else if (nextExp.type === 'equation' && nextExp.text) {
                  explanation += '\n' + nextExp.text.trim();
                } else {
                  break;
                }
                j++;
              }
              continue;
            }
          }

          // 选项列表
          if (next.type === 'list' && next.list_items) {
            const firstItem = next.list_items[0] || '';
            if (/^[A-D]/.test(firstItem) || /^\([A-D]\)/.test(firstItem)) {
              // 这是选项
              options = extractOptionsFromListItems(next.list_items);
              j++;
              continue;
            }
          }

          // 选项文本块（A. 或 (A) 或 A 格式）
          if (next.type === 'text' && next.text &&
              (/^[A-D]\s*[.．]/.test(next.text.trim()) ||
               /^\([A-D]\)\s*/.test(next.text.trim()) ||
               /^[A-D]\s+/.test(next.text.trim()) ||
               /^[A-D][^\s]/.test(next.text.trim()))) {
            const m = next.text.trim().match(/^\(?([A-D])\)?\s*[.．]\s*(.*)/) ||
                      next.text.trim().match(/^\(([A-D])\)\s*(.*)/) ||
                      next.text.trim().match(/^([A-D])\s+(.*)/) ||
                      next.text.trim().match(/^([A-D])([^\s].*)/);
            if (m) options.push(`${m[1]}. ${m[2]!.trim()}`);
            j++;
            continue;
          }

          // 方程块 - 追加到题目
          if (next.type === 'equation' && next.text) {
            questionText += '\n' + next.text.trim();
            j++;
            continue;
          }

          // 代码块 - 追加到题目
          if (next.type === 'code' && next.code_body) {
            questionText += '\n```\n' + next.code_body + '\n```';
            j++;
            continue;
          }

          // 图片块 — 内联插入 <img> 标签保持位置，同时添加到 relatedImages 备用
          if (next.type === 'image' && next.img_path) {
            questionText += `\n<img src="${next.img_path}" alt="题目配图" />\n`;
            relatedImages.push(next.img_path);
            j++;
            continue;
          }

          // 表格块 - 追加到题目
          if (next.type === 'table' && next.table_body) {
            questionText += '\n' + next.table_body;
            j++;
            continue;
          }

          // 页眉页脚 - 跳过
          if (next.type === 'page_number' || next.type === 'header' || next.type === 'footer') {
            j++;
            continue;
          }

          // 普通文本块（非题号开头）- 追加到题目
          if (next.type === 'text' && next.text) {
            const nextText = next.text.trim();
            if (!isSectionHeader(nextText) && !isExamInstruction(nextText) && !/微信公众号/.test(nextText)) {
              questionText += '\n' + nextText;
              j++;
              continue;
            }
          }

          break;
        }

        // 清理题干中的多余前缀
        questionText = questionText
          .replace(/（预计占\d+[~～]\d+分）\s*/g, '')
          .replace(/（本题满分\d+分）\s*\n?\s*/g, '')
          .trim();

        // 如果是选择题但没有提取到选项，尝试从题干中提取
        if (currentType === 'choice' && options.length === 0) {
          // 匹配 "A. xxx" 或 "(A) xxx" 或 "A xxx" 格式的选项
          const optMatches = questionText.match(/(?:^|\n)\s*[A-D]\s*[.．]\s*.+/g) ||
                            questionText.match(/(?:^|\n)\s*\([A-D]\)\s*.+/g);
          if (optMatches && optMatches.length >= 2) {
            options = optMatches.map(m => m.trim());
            // 从题干中移除选项部分
            for (const opt of options) {
              questionText = questionText.replace(opt, '').trim();
            }
          }
        }

        // 创建题目
        // 选择题: answer=字母, explanation=解析
        // 大题:   answer=答案内容, explanation=解析
        const isChoice = currentType === 'choice';
        const ansLetter = choiceAnswerMap.get(num) || '';
        const ansContent = essayAnswerMap.get(num) || '';
        const expContent = explanationMap.get(num) || explanation || '';
        const finalAnswer = isChoice ? (ansLetter || explanation.match(/答案[是为]?\s*([A-D])/)?.[1] || '') : (ansContent || '');
        const finalExplanation = expContent || (isChoice ? '' : ansContent);

        const q: ExamQuestion = {
          id: `exam-${year}年计算机统考真题及解析-${String(num).padStart(3, '0')}`,
          type: currentType,
          question: questionText.trim(),
          options: options.length > 0 ? options : null,
          answer: finalAnswer,
          explanation: finalExplanation,
          relatedImages,
          subject: '408计算机统考',
          chapter: `${year}年真题`,
          difficulty: 3,
          imageStatus: relatedImages.length > 0 ? 'has_image' : 'no_image',
        };
        questions.push(q);

        i = j;
        continue;
      }
    }

    i++;
  }

  // 解析综合题区域
  i = comprehensiveStartIdx;
  while (i < blocks.length) {
    const block = blocks[i]!;

    // 跳过页眉页脚
    if (block.type === 'footer' || block.type === 'header' || block.type === 'page_number') {
      i++;
      continue;
    }

    // 跳过页眉（微信公众号等）
    if (block.type === 'text' && block.text && /微信公众号|再来一杯柠檬水/.test(block.text)) {
      i++;
      continue;
    }

    // 检测分节标题
    if (block.type === 'text' && block.text && isSectionHeader(block.text)) {
      i++;
      continue;
    }

    // 处理【解析】或【答案】标记 - 分配给当前最后的综合题
    if (block.type === 'text' && block.text) {
      const ansMatch = block.text.match(/【解析\s*\d*】\s*(.*)/) || block.text.match(/【答案】\s*(.*)/);
      if (ansMatch && questions.length > 0) {
        const lastQ = questions[questions.length - 1]!;
        // 统一 answer 为 string（兼容历史 string[] 数据），避免数组拼接出错
        let lastAns = answerToStr(lastQ.answer);
        const ansContent = ansMatch[1]!.trim();
        if (ansContent) {
          lastAns = (lastAns ? lastAns + '\n' : '') + ansContent;
          lastQ.answer = lastAns;
          lastQ.explanation = lastAns;
        }
        i++;
        // Collect subsequent answer content blocks
        while (i < blocks.length) {
          const next = blocks[i]!;
          if (next.type === 'text' && next.text) {
            const nextText = next.text.trim();
            // Stop at new question number, section header, or another answer marker
            if (/^\d+\s*[.．、（]/.test(nextText) || isSectionHeader(nextText) || /【解析|【答案】/.test(nextText)) break;
            if (/微信公众号|再来一杯柠檬水/.test(nextText)) { i++; continue; }
            lastAns = lastAns + '\n' + nextText;
            lastQ.answer = lastAns;
            lastQ.explanation = lastAns;
          } else if (next.type === 'code' && next.code_body) {
            lastAns = lastAns + '\n```\n' + next.code_body + '\n```';
            lastQ.answer = lastAns;
            lastQ.explanation = lastAns;
          } else if (next.type === 'list' && next.list_items) {
            lastAns = lastAns + '\n' + next.list_items.join('\n');
            lastQ.answer = lastAns;
            lastQ.explanation = lastAns;
          } else if (next.type === 'equation' && next.text) {
            lastAns = lastAns + '\n' + next.text.trim();
            lastQ.answer = lastAns;
            lastQ.explanation = lastAns;
          } else if (next.type === 'footer' || next.type === 'header') {
            i++;
            continue;
          } else {
            break;
          }
          i++;
        }
        continue;
      }
    }

    // 处理题目开始（文本块以题号开头）
    if (block.type === 'text' && block.text) {
      const text = block.text.trim();
      const qMatch = text.match(/^(\d+)\s*[.．、（]\s*(.*)/s);

      if (qMatch) {
        const num = parseInt(qMatch[1]!);
        const qContent = qMatch[2]!.trim();

        // 检测是否为答案块（格式: "41.【解析】..." 或 "41. 答案内容【解析】..."）
        const isAnswerBlock = /【解析|【答案】/.test(text);
        if (isAnswerBlock && questions.length > 0) {
          // 这是一个答案块，分配给对应的题目
          const targetQ = questions.find(q => q.id.endsWith('-' + String(num).padStart(3, '0')));
          if (targetQ) {
            // 提取答案内容（去掉题号和【解析】/【答案】标记）
            let ansContent = text.replace(/^\d+\s*[.．、（]\s*/, '').trim();
            ansContent = ansContent.replace(/【解析\s*\d*】\s*/g, '').replace(/【答案】\s*/g, '').trim();
            // 统一 answer 为 string（兼容历史 string[] 数据），避免数组拼接出错
            let tAns = answerToStr(targetQ.answer);
            if (ansContent) {
              tAns = (tAns ? tAns + '\n' : '') + ansContent;
              targetQ.answer = tAns;
              targetQ.explanation = tAns;
            }
            i++;
            // 收集后续答案内容
            while (i < blocks.length) {
              const next = blocks[i]!;
              if (next.type === 'text' && next.text) {
                const nextText = next.text.trim();
                if (/^\d+\s*[.．、（]/.test(nextText) || isSectionHeader(nextText) || /【解析|【答案】/.test(nextText)) break;
                if (/微信公众号|再来一杯柠檬水/.test(nextText)) { i++; continue; }
                tAns = tAns + '\n' + nextText;
                targetQ.answer = tAns;
                targetQ.explanation = tAns;
              } else if (next.type === 'code' && next.code_body) {
                tAns = tAns + '\n```\n' + next.code_body + '\n```';
                targetQ.answer = tAns;
                targetQ.explanation = tAns;
              } else if (next.type === 'list' && next.list_items) {
                tAns = tAns + '\n' + next.list_items.join('\n');
                targetQ.answer = tAns;
                targetQ.explanation = tAns;
              } else if (next.type === 'equation' && next.text) {
                tAns = tAns + '\n' + next.text.trim();
                targetQ.answer = tAns;
                targetQ.explanation = tAns;
              } else if (next.type === 'image' && next.img_path) {
                i++;
                continue;
              } else {
                break;
              }
              i++;
            }
            continue;
          }
        }

        // 只处理综合题 (41-47)
        if (num >= 41 && num <= 47) {
          currentType = 'essay';

          // 收集题目内容（可能跨多个块）
          let questionText = qContent;
          const relatedImages: string[] = [];

          // 向后查看，收集同一题的内容
          let j = i + 1;
          while (j < blocks.length) {
            const next = blocks[j]!;

            // 遇到新题号或答案标记则停止
            if (next.type === 'text' && next.text) {
              const nextMatch = next.text.trim().match(/^(\d+)\s*[.．、（]/);
              if (nextMatch && parseInt(nextMatch[1]!) !== num) break;
              if (/【参考答案】/.test(next.text)) break;
              if (/【解析|【答案】/.test(next.text)) break;
              if (isSectionHeader(next.text)) break;
            }

            // 方程块 - 追加到题目
            if (next.type === 'equation' && next.text) {
              questionText += '\n' + next.text.trim();
              j++;
              continue;
            }

            // 代码块 - 追加到题目
            if (next.type === 'code' && next.code_body) {
              // 检查code_body是否已经包含```标记
              if (next.code_body.includes('```')) {
                questionText += '\n' + next.code_body;
              } else {
                questionText += '\n```\n' + next.code_body + '\n```';
              }
              j++;
              continue;
            }

            // 图片块 — 内联插入 <img> 标签保持位置
            if (next.type === 'image' && next.img_path) {
              questionText += `\n<img src="${next.img_path}" alt="题目配图" />\n`;
              relatedImages.push(next.img_path);
              j++;
              continue;
            }

            // 表格块 - 追加到题目
            if (next.type === 'table' && next.table_body) {
              questionText += '\n' + next.table_body;
              j++;
              continue;
            }

            // 列表块 - 追加到题目
            if (next.type === 'list' && next.list_items) {
              const firstItem = next.list_items[0] || '';
              // 如果是选项列表，停止
              if (/^[A-D]/.test(firstItem) || /^\([A-D]\)/.test(firstItem)) break;
              // 否则追加到题目
              questionText += '\n' + next.list_items.join('\n');
              j++;
              continue;
            }

            // 普通文本块（非题号开头）- 追加到题目
            if (next.type === 'text' && next.text) {
              const nextText = next.text.trim();
              if (!isSectionHeader(nextText) && !isExamInstruction(nextText) && !/微信公众号/.test(nextText) && !/【参考答案】/.test(nextText)) {
                questionText += '\n' + nextText;
                j++;
                continue;
              }
            }

            break;
          }

          // 清理题干
          questionText = questionText
            .replace(/（预计占\d+[~～]\d+分）\s*/g, '')
            .replace(/（本题满分\d+分）\s*\n?\s*/g, '')
            .trim();

          // 创建题目
          const q: ExamQuestion = {
            id: `exam-${year}年计算机统考真题及解析-${String(num).padStart(3, '0')}`,
            type: currentType,
            question: questionText.trim(),
            options: null,
            answer: essayAnswerMap.get(num) || choiceAnswerMap.get(num) || '',
            explanation: explanationMap.get(num) || essayAnswerMap.get(num) || '',
            relatedImages,
            subject: '408计算机统考',
            chapter: `${year}年真题`,
            difficulty: 3,
            imageStatus: relatedImages.length > 0 ? 'has_image' : 'no_image',
          };
          questions.push(q);

          i = j;
          continue;
        }
      }
    }

    i++;
  }

  // 后处理: 从解析文本中提取缺失的选择题答案
  for (const q of questions) {
    if (q.type === 'choice' && !q.answer && q.explanation) {
      // 匹配 "答案是A" "答案为B" "答案是选项C" "正确答案为D" 等
      const m = q.explanation.match(/答案[是为]?\s*(?:选项)?\s*([A-D])/);
      if (m) q.answer = m[1]!;
    }
  }

  // 按题号排序
  questions.sort((a, b) => {
    const mA = a.id.match(/-(\d+)$/);
    const mB = b.id.match(/-(\d+)$/);
    return (mA ? parseInt(mA[1]!) : 0) - (mB ? parseInt(mB[1]!) : 0);
  });

  return questions;
}

// ──────────────────── 主函数 ────────────────────

function processYear(year: number): ExamQuestion[] {
  const dirEntry = MINERU_DIRS[year];
  if (!dirEntry) {
    console.error(`[错误] 未找到 ${year} 年的 MinerU 目录`);
    return [];
  }

  // 支持多个MinerU目录合并
  const dirNames = Array.isArray(dirEntry) ? dirEntry : [dirEntry];
  const allBlocks: MineruBlock[] = [];

  for (const dirName of dirNames) {
    const dirPath = path.join(__dirname, dirName);
    if (!fs.existsSync(dirPath)) {
      console.warn(`[警告] 目录不存在，跳过: ${dirName}`);
      continue;
    }

    const jsonPath = findContentListJson(dirPath);
    if (!jsonPath) {
      console.warn(`[警告] 未找到 content_list.json，跳过: ${dirName}`);
      continue;
    }

    console.log(`[${year}] 读取: ${dirName}/${path.basename(jsonPath)}`);
    const rawBlocks: MineruBlock[] = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
    console.log(`[${year}]   → ${rawBlocks.length} 个块`);
    allBlocks.push(...rawBlocks);
  }

  if (allBlocks.length === 0) {
    console.error(`[错误] ${year} 年无有效数据`);
    return [];
  }

  console.log(`[${year}] 合并后共 ${allBlocks.length} 个块`);

  const questions = parseMineruContent(allBlocks, year);
  console.log(`[${year}] 解析出 ${questions.length} 道题`);

  const choiceCount = questions.filter(q => q.type === 'choice').length;
  const essayCount = questions.filter(q => q.type === 'essay').length;
  const withAnswer = questions.filter(q => q.answer && q.answer.length > 0).length;
  console.log(`[${year}] 选择: ${choiceCount}, 解答: ${essayCount}, 有答案: ${withAnswer}/${questions.length}`);

  return questions;
}

function saveExam(questions: ExamQuestion[], year: number): string {
  const outPath = path.join(__dirname, `${year}年计算机统考真题及解析_exam.json`);
  fs.writeFileSync(outPath, JSON.stringify(questions, null, 2), 'utf-8');
  console.log(`[${year}] 已保存: ${outPath}`);
  return outPath;
}

// ──────────────────── CLI ────────────────────

const targetYear = process.argv[2] ? parseInt(process.argv[2]) : null;

if (targetYear) {
  const questions = processYear(targetYear);
  if (questions.length > 0) saveExam(questions, targetYear);
} else {
  const years = Object.keys(MINERU_DIRS).map(Number).sort();
  console.log(`将处理以下年份: ${years.join(', ')}`);
  for (const year of years) {
    const questions = processYear(year);
    if (questions.length > 0) saveExam(questions, year);
  }
}
