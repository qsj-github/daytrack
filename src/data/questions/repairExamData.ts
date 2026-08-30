/**
 * 题库数据一次性修复脚本（dry-run 默认，--apply 落盘）
 *
 * 修复范围（2026-08 审查结论）：
 *  1. 规则清理：答案/解析中残留的 `##` 小节标记、广告水印行、`- 真题精解` 类模板标签、
 *     2023 英二 explanation 中字面 `$12 billion` 的未转义 `$`、2012-042 答案内 404 图片。
 *  2. 王道教材回填：48 道缺答案选择题从王道 full.md 的「答案与解析」小节回填 answer，
 *     多空题（答案含多个字母）转 short-answer；错位解析替换为 md 原文；选项缺失时从 md 恢复。
 *  3. 定向修复：23 题 `$`/`$$` 定界符错乱（按上下文重建）、5 道数学卷结构题、
 *     os-544/cn-063 缺失的 B 选项。
 *
 * 约束：只改内容字段，绝不改 id（id 关联用户练习记录）。
 * 用法：npx tsx src/data/questions/repairExamData.ts [--apply]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR = __dirname;
const APPLY = process.argv.includes('--apply');

interface Q {
  id: string;
  type: string;
  question: string;
  options?: string[] | null;
  answer: string;
  explanation?: string;
  passage?: string;
  status?: 'needs_review';
  [k: string]: unknown;
}

type TextField = 'question' | 'answer' | 'explanation' | 'passage';

interface FieldReplace { field: TextField; find?: string; findRegex?: RegExp; replace: string; }
interface CuratedFix {
  file: string;
  id: string;
  set?: Partial<Q>;
  fieldReplace?: FieldReplace[];
  note?: string;
}

const changes: { file: string; id: string; action: string }[] = [];
const misses: string[] = [];

function log(file: string, id: string, action: string) {
  changes.push({ file, id, action });
}
function miss(what: string) {
  misses.push(what);
}

// ─────────────────────────── 1. 规则清理 ───────────────────────────

/** 去掉行首 markdown 标题标记（跳过代码围栏与 <pre> 内部） */
function stripHeadingHashes(s: string): string {
  const segments = s.split(/(```[\s\S]*?```|<pre[\s\S]*?<\/pre>)/g);
  return segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // 围栏/pre 原样保留
      return seg.replace(/^#{1,4}[ \t]+/gm, '').replace(/^#{1,4}[ \t]*$/gm, '');
    })
    .join('');
}

const AD_LINE = /(南山采菊花|关注公众号.*网盘群|免费网盘群|无水印\s*PDF)/;
const TEMPLATE_BULLET = /^- (真题精解|经典搭配|词汇注释与难句分析)[ \t]*$/gm;

function removeAdLines(s: string): string {
  const lines = s.split('\n').filter((line) => {
    const t = line.trim();
    if (t === '[QR Code]' || t === '[QR code]') return false;
    if (AD_LINE.test(t)) return false;
    return true;
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

function ruleClean(q: Q, file: string): void {
  for (const field of ['question', 'answer', 'explanation', 'passage'] as TextField[]) {
    const orig = q[field];
    if (typeof orig !== 'string' || !orig) continue;
    let s = orig;
    s = stripHeadingHashes(s);
    s = removeAdLines(s);
    s = s.replace(TEMPLATE_BULLET, '$1');
    if (s !== orig) {
      q[field] = s;
      log(file, q.id, `rule-clean:${field}`);
    }
  }
}

// ─────────────────────────── 2. 定向修复 ───────────────────────────

const L = String.raw;

/** 多行工具：每行用 String.raw，join 成真实换行 */
function lines(...rows: string[]): string {
  return rows.join('\n');
}

const CURATED: CuratedFix[] = [
  // ── 2023 英二：字面 $12 billion 转义 ──
  {
    file: '2023年英语二真题_exam.json',
    id: '*',
    note: 'escape $12 billion',
    fieldReplace: [
      { field: 'explanation', find: L`$12 billion`, replace: L`\$12 billion` },
    ],
  },
  // ── 2012-042 答案内 404 图片 ──
  {
    file: '2012年计算机统考真题及解析_exam.json',
    id: 'exam-2012年计算机统考真题及解析-042',
    note: 'remove 404 img from answer',
    fieldReplace: [
      {
        field: 'answer',
        findRegex: /\s*<img src="\/data\/exams\/exam-408-2012\/imgs\/1c4cc850403222b72146d1b81869f0533cb74e3418efe440e7d62257b7bb7be6\.jpg"[^>]*>/,
        replace: '',
      },
    ],
  },
  // ── 2009-020 总线带宽公式重建 ──
  {
    file: '2009年计算机统考真题及解析_exam.json',
    id: 'exam-2009年计算机统考真题及解析-020',
    note: '带宽公式重建 4B/(2×0.1μs)=20MB/s',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`故总线带宽为$\mathrm{B}$/(2$\times\mathrm{sB}$$/(0.2$\times$\mathrm{s}\mathrm{MB/s}$。`,
        replace: L`故总线带宽为 $4\mathrm{B}/(2 \times 0.2\mathrm{\mu s}) = 20\mathrm{MB/s}$。`,
      },
    ],
  },
  // ── 2009-039 拥塞窗口 ──
  {
    file: '2009年计算机统考真题及解析_exam.json',
    id: 'exam-2009年计算机统考真题及解析-039',
    note: 'ssthresh/拥塞窗口数值重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`慢开始门限 ssthresh 变为$\mathrm{~KB}$ / 2 = 8 $\mathrm{~KB}$, 拥塞窗口变为$1 \mathrm{~KB}$`,
        replace: L`慢开始门限 ssthresh 变为 $16 \mathrm{~KB} / 2 = 8 \mathrm{~KB}$，拥塞窗口变为 $1 \mathrm{~KB}$`,
      },
      {
        field: 'explanation',
        find: L`拥塞窗口大小依次为$\mathrm{~KB~KB}$$ 、 8 \mathrm{~KB}$,`,
        replace: L`拥塞窗口大小依次为 $2 \mathrm{~KB}$、$4 \mathrm{~KB}$、$8 \mathrm{~KB}$,`,
      },
    ],
  },
  // ── 2009-045 进程题干 ──
  {
    file: '2009年计算机统考真题及解析_exam.json',
    id: 'exam-2009年计算机统考真题及解析-045',
    note: 'P1/P2/P3 题干重建',
    fieldReplace: [
      {
        field: 'question',
        find: L`三个进程$\mathrm{PP}$$_{3}$互斥使用一个包含$N (N > 0)\mathrm{P}_{1}$每次用`,
        replace: L`三个进程 $\mathrm{P}_{1}$、$\mathrm{P}_{2}$ 和 $\mathrm{P}_{3}$ 互斥使用一个包含 $N$（$N > 0$）个单元的缓冲区；$\mathrm{P}_{1}$每次用`,
      },
    ],
  },
  // ── 2009-046 访存时间计算 ──
  {
    file: '2009年计算机统考真题及解析_exam.json',
    id: 'exam-2009年计算机统考真题及解析-046',
    note: '访存时间算式重建',
    fieldReplace: [
      {
        field: 'answer',
        find: L`共计 $\mathrm{ns}\mathrm{ns}\mathrm{ns}$ = 210$\mathrm{ns}$ 。`,
        replace: L`共计 $10\mathrm{ns} + 100\mathrm{ns} + 100\mathrm{ns} = 210\mathrm{ns}$ 。`,
      },
      {
        field: 'answer',
        find: L`共计 $\mathrm{ns}\mathrm{ns}\mathrm{ns}\mathrm{ns}$$\mathrm{ns}$ = 100000220$\mathrm{ns}$ 。`,
        replace: L`共计 $10\mathrm{ns} + 100\mathrm{ns} + 10^{8}\mathrm{ns} + 10\mathrm{ns} + 100\mathrm{ns} = 100000220\mathrm{ns}$ 。`,
      },
    ],
  },
  // ── 2010-043 目标地址范围 ──
  {
    file: '2010年计算机统考真题及解析_exam.json',
    id: 'exam-2010年计算机统考真题及解析-043',
    note: '地址范围表述重建',
    fieldReplace: [
      {
        field: 'answer',
        find: L`故转移指令的目标地址范围为 $\mathrm{HFFFFH}$$(0 \sim 2^{16} - 1)$ 。`,
        replace: L`故转移指令的目标地址范围为 $0000\mathrm{H} \sim \mathrm{FFFFH}$（即 $0 \sim 2^{16} - 1$）。`,
      },
    ],
  },
  // ── 2011-021 中断屏蔽字题干（源自 full.md 原文）──
  {
    file: '2011年计算机统考真题及解析_exam.json',
    id: 'exam-2011年计算机统考真题及解析-021',
    note: '题干按 full.md 原文重建',
    fieldReplace: [
      {
        field: 'question',
        find: L`某计算机有五级中断$\mathrm{L}\mathrm{M}\mathrm{M}\mathrm{M}\mathrm{M}$_0$\mathrm{M}$_i = 1 (0 \leqslant i \leqslant 4)$\mathrm{L}$_i$\mathrm{L}$_4 \rightarrow $\mathrm{L}\mathrm{L}\mathrm{L}\mathrm{L}$$_3\mathrm{L}_1$的中断处理程序中设置的中断屏蔽字是 （）。`,
        replace: L`某计算机有五级中断 $\mathrm{L}_4 \sim \mathrm{L}_0$，中断屏蔽字为 $\mathrm{M}_4\mathrm{M}_3\mathrm{M}_2\mathrm{M}_1\mathrm{M}_0$，$\mathrm{M}_i = 1 (0 \leqslant i \leqslant 4)$ 表示对 $\mathrm{L}_i$ 级中断进行屏蔽。若中断响应优先级从高到低的顺序是 $\mathrm{L}_4 \rightarrow \mathrm{L}_0 \rightarrow \mathrm{L}_2 \rightarrow \mathrm{L}_1 \rightarrow \mathrm{L}_3$，则 $\mathrm{L}_1$ 的中断处理程序中设置的中断屏蔽字是 （）。`,
      },
    ],
  },
  // ── 2011-043 补码运算公式碎片 ──
  {
    file: '2011年计算机统考真题及解析_exam.json',
    id: 'exam-2011年计算机统考真题及解析-043',
    note: 'mod 2^n 公式碎片重建',
    fieldReplace: [
      {
        field: 'answer',
        findRegex: /\$\\mathrm\{补mod ?\}\$\$\s*2\^\{n\}\)\$/,
        replace: L`$[a-b]_{补} = [a]_{补} + [-b]_{补}\ (\mathrm{mod}\ 2^{n})$`,
      },
    ],
  },
  // ── 2013-043 CPU 执行时间 ──
  {
    file: '2013年计算机统考真题及解析_exam.json',
    id: 'exam-2013年计算机统考真题及解析-043',
    note: '执行时间算式重建',
    fieldReplace: [
      {
        field: 'answer',
        find: L`命中时的指令执行时间： $100 \times 4 $\times$\mathrm{ns}$ = 500 $\mathrm{ns}$ 。`,
        replace: L`命中时的指令执行时间： $100 \times 4 \times 1.25\mathrm{ns} = 500\mathrm{ns}$ 。`,
      },
      {
        field: 'answer',
        find: L`额外开销： $1.2 \times 100 \times 5\% $\times$\mathrm{ns}$ = 510 $\mathrm{ns}$ 。`,
        replace: L`额外开销： $1.2 \times 100 \times 5\% \times 85\mathrm{ns} = 510\mathrm{ns}$ 。`,
      },
      {
        field: 'answer',
        find: L`BP 的 CPU 执行时间： $\mathrm{nsns}$$ = 1010 \mathrm{ns}$ 。`,
        replace: L`BP 的 CPU 执行时间： $500\mathrm{ns} + 510\mathrm{ns} = 1010\mathrm{ns}$ 。`,
      },
    ],
  },
  // ── 2015-006 Prim/Kruskal 解析 ──
  {
    file: '2015年计算机统考真题及解析_exam.json',
    id: 'exam-2015年计算机统考真题及解析-006',
    set: { status: 'needs_review' },
    note: '最小边表述重建；Kruskal→Prim 依据"从V4开始"上下文推断，待人工复核',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`从$\mathrm{V}_{4}$开始, Kruskal 算法选中的第一条边一定是权值最小的$\mathrm{VV}$$_{4})\mathrm{V}_{1}$和$V_{4}$已经可达`,
        replace: L`从$\mathrm{V}_{4}$开始, Prim 算法选中的第一条边一定是权值最小的边 $(\mathrm{V}_{4}, \mathrm{V}_{1})$，此时$\mathrm{V}_{1}$和$V_{4}$已经可达`,
      },
    ],
  },
  // ── 2015-035 滑动窗口 ──
  {
    file: '2015年计算机统考真题及解析_exam.json',
    id: 'exam-2015年计算机统考真题及解析-035',
    note: '发送时延/利用率公式重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`一个帧的发送时延为$\mathrm{Bkbps}$$ = 62.5\mathrm{ms}$。`,
        replace: L`一个帧的发送时延为 $1000 \times 8\,\mathrm{bit} / 128\,\mathrm{kbps} = 62.5\mathrm{ms}$。`,
      },
      {
        field: 'explanation',
        find: L`依题意，有$(n$\times$\mathrm{ms}\mathrm{ms}\mathrm{ms}$\times$2)\geqslant80\%$，得$n\geqslant7.2$`,
        replace: L`依题意，有 $(n \times 62.5\mathrm{ms})/(250\mathrm{ms} \times 2 + 62.5\mathrm{ms}) \geqslant 80\%$，得 $n \geqslant 7.2$`,
      },
    ],
  },
  // ── 2018-009 ASL ──
  {
    file: '2018年计算机统考真题及解析_exam.json',
    id: 'exam-2018年计算机统考真题及解析-009',
    note: 'ASL 下标公式修正 + 去孤立 $$',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`根据题意，得到的 HT 如下：$\mathrm{ASL}$ _ {\text{ 成功 }} = (1 + 2 + 3) / 3 = 2 。$$`,
        replace: L`根据题意，得到的 HT 如下：$\mathrm{ASL}_{\text{成功}} = (1 + 2 + 3) / 3 = 2$。`,
      },
    ],
  },
  // ── 2018-041 标记数组 ──
  {
    file: '2018年计算机统考真题及解析_exam.json',
    id: 'exam-2018年计算机统考真题及解析-041',
    note: '标记数组表述重建',
    fieldReplace: [
      {
        field: 'answer',
        find: L`从 A[0] 开始遍历 A, 若 $\mathrm{AA}$$[i] - 1] = 1$ ; 否则不进行操作。`,
        replace: L`从 A[0] 开始遍历 A, 若 $\mathrm{A}[i] \geqslant 1$ 且 $\mathrm{A}[i] \leqslant n$，则置 $\mathrm{B}[\mathrm{A}[i] - 1] = 1$；否则不进行操作。`,
      },
    ],
  },
  // ── 2018-046 索引结点簇数 ──
  {
    file: '2018年计算机统考真题及解析_exam.json',
    id: 'exam-2018年计算机统考真题及解析-046',
    note: '按 full.md 原文重建簇数表述',
    fieldReplace: [
      {
        field: 'question',
        find: L`文件系统用$\mathrm{MM}$$ = 2^{20})$个簇存放文件索引结点`,
        replace: L`文件系统用 $1 \mathrm{M}$（$1 \mathrm{M} = 2^{20}$）个簇存放文件索引结点`,
      },
    ],
  },
  // ── 2019-036 最小帧长 ──
  {
    file: '2019年计算机统考真题及解析_exam.json',
    id: 'exam-2019年计算机统考真题及解析-036',
    note: '传播时延算式重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`已知最小帧长为128B，数据传输率为$\mathrm{Mb/s}=12.5\mathrm{MB/s}$，计算得单向传播延时为$\mathrm{B}\mathrm{MBps}$$\times$2)=5.12\times10^{-6}$\mathrm{s}$，即$5.12\mu\mathrm{s}$。`,
        replace: L`已知最小帧长为128B，数据传输率为 $100\mathrm{Mb/s} = 12.5\mathrm{MB/s}$，计算得单向传播延时为 $128 \times 8\mathrm{bit}/(100\mathrm{Mb/s} \times 2) = 5.12\times 10^{-6}\mathrm{s}$，即 $5.12\mu\mathrm{s}$。`,
      },
    ],
  },
  // ── 2023-020 总线传输 ──
  {
    file: '2023年计算机统考真题及解析_exam.json',
    id: 'exam-2023年计算机统考真题及解析-020',
    note: '传输次数/时间算式重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`即 $1 $\times$\mathrm{~次/s}$ ,`,
        replace: L`即 $1 \times 10^{9}$ 次/s,`,
      },
      {
        field: 'explanation',
        find: L`所以每个时钟周期为 $\mathrm{~s}$ = 1 $\mathrm{ns}$ 。`,
        replace: L`所以每个时钟周期为 $1/1\mathrm{GHz} = 1\mathrm{ns}$ 。`,
      },
      {
        field: 'explanation',
        find: L`需要传输 $(32 $\times$\mathrm{bitbit}$$ = 4$ 次`,
        replace: L`需要传输 $32\mathrm{B}/8\mathrm{B} = 4$ 次`,
      },
      {
        field: 'explanation',
        find: L`因此读取一个主存块的时间为 $4 $\times$\mathrm{ns}$ = 32 $\mathrm{ns}$ 。`,
        replace: L`因此读取一个主存块的时间为 $4 \times 8\mathrm{ns} = 32\mathrm{ns}$ 。`,
      },
    ],
  },
  // ── 2023-044 跳转地址 ──
  {
    file: '2023年计算机统考真题及解析_exam.json',
    id: 'exam-2023年计算机统考真题及解析-044',
    note: '跳转地址算式重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`则跳转地址为 $\mathrm{BHH}$$ = 00401084 \mathrm{H}$ 。`,
        replace: L`则跳转地址为 $0040107\mathrm{BH} + 09\mathrm{H} = 00401084\mathrm{H}$ 。`,
      },
    ],
  },
  // ── 2024-033 吞吐量 ──
  {
    file: '2024年计算机统考真题及解析_exam.json',
    id: 'exam-2024年计算机统考真题及解析-033',
    note: '带宽 100/10/100（官方答案 B=10Mb/s），瓶颈链路论证重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: lines(
          L`在本题中，H1 和 H2 之间的数据传输有三种可能的路径：1、经过两条带宽为 $\mathrm{Mb/s}$ 的路径；2、经过一条带宽为 $\mathrm{Mb/s}$ 的路径；3、经过两条 $\mathrm{Mb/s}$ 的路径。无论选择哪种路径，数据传输都必须经过带宽为 $\mathrm{Mb/s}$ 的链路（H1 到路由）和 $\mathrm{Mb/s}$ 的链路（路由到 H2）。在理想环境下（即未提及拥塞或数据包丢失的情况），整体吞吐量由瓶颈链路的带宽决定。因此，这三种不同路径的整体数据吞吐量分别为： $\mathrm{Mb}\mathrm{s}\mathrm{Mb}\mathrm{s}$$\mathrm{Mb/s}$ ，因此，最大吞吐量为 $\mathrm{Mb/s}$ 。`,
        ),
        replace: lines(
          L`在本题中，H1 和 H2 之间的每一条可能路径都必须经过带宽为 $10 \mathrm{Mb/s}$ 的链路（R1 到 R2），同时数据传输都必须经过带宽为 $100 \mathrm{Mb/s}$ 的链路（H1 到路由器）和带宽为 $100 \mathrm{Mb/s}$ 的链路（路由器到 H2）。在理想环境下（即未提及拥塞或数据包丢失的情况），整体吞吐量由瓶颈链路的带宽决定。因此，这三种不同路径的整体数据吞吐量最大均为 $10 \mathrm{Mb/s}$，即 H1 到 H2 的最大吞吐量约为 $10 \mathrm{Mb/s}$。`,
        ),
      },
    ],
  },
  // ── 2024-038 TCP 关闭时间 ──
  {
    file: '2024年计算机统考真题及解析_exam.json',
    id: 'exam-2024年计算机统考真题及解析-038',
    note: '4RTT+2MSL 算式重建',
    fieldReplace: [
      {
        field: 'explanation',
        find: L`所需的时间至少是 $\mathrm{RTTMSL}$$ = 60.04 \mathrm{~s}$ 。`,
        replace: L`所需的时间至少是 $4 \times \mathrm{RTT} + 2 \times \mathrm{MSL} = 4 \times 10\mathrm{ms} + 2 \times 30\mathrm{s} = 60.04\mathrm{s}$ 。`,
      },
    ],
  },
  // ── 2024-043 (5)(6) 小问拆分（官方原题）──
  {
    file: '2024年计算机统考真题及解析_exam.json',
    id: 'exam-2024年计算机统考真题及解析-043',
    note: '(5)(6) 两小问按官方原题拆分重建',
    fieldReplace: [
      {
        field: 'question',
        find: lines(
          L`(5) 若一条指令的机器码是 A040 A103H, 则该指令一定是 $\mathrm{~HFFFF}$$ \quad \mathrm{A2D0H}$ , 则所读取数据的存储地址是什么? (2 分)`,
        ),
        replace: lines(
          L`(5) 若一条指令的机器码是 A040 A103H, 则该指令一定是 lw 指令, 为什么? (2 分)`,
          L`(6) 若执行该指令时, R[01H] = FFFF A2D0H, 则所读取数据的存储地址是多少? (2 分)`,
        ),
      },
      {
        field: 'explanation',
        findRegex: /\(5\) 因为 A040 A103H=101000000100 00001 010 00010 0000011B，根据指令格式中 IR\[6:0\]=0000011B，IR\[14:12\]=010B，可以判定该指令是 1w 指令。1w 指令所读取数据的存储地址为 FFFF 9CD4H。/,
        replace: lines(
          L`(5) 因为 A040 A103H=101000000100 00001 010 00010 0000011B，根据指令格式中 IR[6:0]=0000011B，IR[14:12]=010B，可以判定该指令是 lw 指令。`,
          L`(6) 机器码中 IR[31:20]=A04H 为补码表示的偏移量，rs1=01H。A04H 的符号位为 1，符号扩展后为 FFFF FA04H。所读取数据的存储地址为 R[01H] + FFFF FA04H = FFFF A2D0H + FFFF FA04H = FFFF 9CD4H（模 $2^{32}$）。`,
        ),
      },
    ],
  },
  // ── 2025-012 C 代码显示 ──
  {
    file: '2025年计算机统考真题及解析_exam.json',
    id: 'exam-2025年计算机统考真题及解析-012',
    note: '代码块 $$ 配对修复',
    fieldReplace: [
      {
        field: 'question',
        find: lines(
          L`在32位计算机上执行下列C语言代码，则ui的真值为`,
          L`$$`,
          L`\text{ short   si } = - 3 2 7 6 7;`,
          L`$$`,
          L`\text{ unsigned   int   ui } = \text{ si };`,
          L`$$`,
        ),
        replace: lines(
          L`在32位计算机上执行下列C语言代码，则ui的真值为`,
          L`$$`,
          L`\text{short   si} = -32767;`,
          L`$$`,
          L`$$`,
          L`\text{unsigned   int   ui} = \text{si};`,
          L`$$`,
        ),
      },
    ],
  },
  // ── 2011-041 AOE 网关键路径（ve/vl/e/l 计算链整体重建，数值与文末两张表交叉一致）──
  {
    file: '2011年计算机统考真题及解析_exam.json',
    id: 'exam-2011年计算机统考真题及解析-041',
    note: 've/vl/e/l 计算链重建（与原表格数值交叉一致）',
    set: {
      answer: lines(
        L`1）在上三角矩阵A[6][6]中，第1行至第5行主对角线上方的元素个数分别为5,4,3,2,1，由此可以画出压缩存储数组中的元素所属行的情况，如下图所示。`,
        L``,
        L`<img src="/data/exams/exam-408-2011/imgs/f69dc9e151e52a62a489639658528e55c05e3dfb5b0ead2fec16f3c367f28e8c.jpg" alt="答案配图">`,
        L``,
        L`用 “平移” 的思想，将前 5 个、后 4 个、后 3 个、后 2 个、后 1 个元素，分别移动到矩阵对角线（“0”）右边的行上。图 G 的邻接矩阵 A 如下所示。`,
        L``,
        L`$$`,
        L`A = [ \begin{array}{c c c c c c} 0 & 4 & 6 & \infty & \infty & \infty \\ \infty & 0 & 5 & \infty & \infty & \infty \\ \infty & \infty & 0 & 4 & 3 & \infty \\ \infty & \infty & \infty & 0 & \infty & 3 \\ \infty & \infty & \infty & \infty & 0 & 3 \\ \infty & \infty & \infty & \infty & \infty & 0 \end{array} ]`,
        L`$$`,
        L``,
        L`2）根据上面的邻接矩阵，画出有向带权图 G，如下图所示。`,
        L``,
        L`<img src="/data/exams/exam-408-2011/imgs/4c97a6dc14c43ed90beb483a8e307487553aeb8ef5f18be8b9dc4f1ec3c574c1.jpg" alt="答案配图">`,
        L``,
        L`3）按照算法，先计算各个事件的最早发生时间，计算过程如下：`,
        L``,
        L`$\operatorname{ve}(1) = \operatorname{ve}(0) + a_{0 \rightarrow 1} = 0 + 4 = 4$；`,
        L`$\operatorname{ve}(2) = \max\left\{\operatorname{ve}(0) + a_{0 \rightarrow 2},\ \operatorname{ve}(1) + a_{1 \rightarrow 2}\right\} = \max(6, 4 + 5) = 9$；`,
        L`$\operatorname{ve}(3) = \operatorname{ve}(2) + a_{2 \rightarrow 3} = 9 + 4 = 13$；`,
        L`$\operatorname{ve}(4) = \operatorname{ve}(2) + a_{2 \rightarrow 4} = 9 + 3 = 12$；`,
        L`$\operatorname{ve}(5) = \max\left\{\operatorname{ve}(3) + a_{3 \rightarrow 5},\ \operatorname{ve}(4) + a_{4 \rightarrow 5}\right\} = \max(16, 15) = 16$；`,
        L``,
        L`再计算各个事件的最迟发生时间 vl()：`,
        L``,
        L`$\operatorname{vl}(5) = \operatorname{ve}(5) = 16$；`,
        L`$\operatorname{vl}(4) = \operatorname{vl}(5) - a_{4 \rightarrow 5} = 16 - 3 = 13$；`,
        L`$\operatorname{vl}(3) = \operatorname{vl}(5) - a_{3 \rightarrow 5} = 16 - 3 = 13$；`,
        L`$\operatorname{vl}(2) = \min\left\{\operatorname{vl}(3) - a_{2 \rightarrow 3},\ \operatorname{vl}(4) - a_{2 \rightarrow 4}\right\} = \min(9, 10) = 9$；`,
        L`$\operatorname{vl}(1) = \operatorname{vl}(2) - a_{1 \rightarrow 2} = 9 - 5 = 4$；`,
        L`$\operatorname{vl}(0) = \min\left\{\operatorname{vl}(2) - a_{0 \rightarrow 2},\ \operatorname{vl}(1) - a_{0 \rightarrow 1}\right\} = \min(3, 0) = 0$；`,
        L``,
        L`即 ve() 和 vl() 数组如下表所示。`,
        L``,
        L`<table><tr><td>i</td><td>0</td><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr><tr><td>ve(i)</td><td>0</td><td>4</td><td>9</td><td>13</td><td>12</td><td>16</td></tr><tr><td>vl(i)</td><td>0</td><td>4</td><td>9</td><td>13</td><td>13</td><td>16</td></tr></table>`,
        L``,
        L`接下来计算所有活动的最早和最迟发生时间 e() 和 l()：`,
        L``,
        L`$\operatorname{e}(a_{0 \rightarrow 1}) = 0$，$\operatorname{l}(a_{0 \rightarrow 1}) = \operatorname{vl}(1) - 4 = 0$；`,
        L`$\operatorname{e}(a_{0 \rightarrow 2}) = 0$，$\operatorname{l}(a_{0 \rightarrow 2}) = \operatorname{vl}(2) - 6 = 3$；`,
        L`$\operatorname{e}(a_{1 \rightarrow 2}) = \operatorname{ve}(1) = 4$，$\operatorname{l}(a_{1 \rightarrow 2}) = \operatorname{vl}(2) - 5 = 4$；`,
        L`$\operatorname{e}(a_{2 \rightarrow 3}) = \operatorname{ve}(2) = 9$，$\operatorname{l}(a_{2 \rightarrow 3}) = \operatorname{vl}(3) - 4 = 9$；`,
        L`$\operatorname{e}(a_{2 \rightarrow 4}) = \operatorname{ve}(2) = 9$，$\operatorname{l}(a_{2 \rightarrow 4}) = \operatorname{vl}(4) - 3 = 10$；`,
        L`$\operatorname{e}(a_{3 \rightarrow 5}) = \operatorname{ve}(3) = 13$，$\operatorname{l}(a_{3 \rightarrow 5}) = \operatorname{vl}(5) - 3 = 13$；`,
        L`$\operatorname{e}(a_{4 \rightarrow 5}) = \operatorname{ve}(4) = 12$，$\operatorname{l}(a_{4 \rightarrow 5}) = \operatorname{vl}(5) - 3 = 13$；`,
        L``,
        L`e()和 l()数组与它们的差值如下表所示。`,
        L``,
        L`<table><tr><td></td><td>$a_{0\rightarrow 1}$</td><td>$a_{0\rightarrow 2}$</td><td>$a_{1\rightarrow 2}$</td><td>$a_{2\rightarrow 3}$</td><td>$a_{2\rightarrow 4}$</td><td>$a_{3\rightarrow 5}$</td><td>$a_{4\rightarrow 5}$</td></tr><tr><td>e()</td><td>0</td><td>0</td><td>4</td><td>9</td><td>9</td><td>13</td><td>12</td></tr><tr><td>l()</td><td>0</td><td>3</td><td>4</td><td>9</td><td>10</td><td>13</td><td>13</td></tr><tr><td>l-e</td><td>0</td><td>3</td><td>0</td><td>0</td><td>1</td><td>0</td><td>1</td></tr></table>`,
        L``,
        L`满足 $l() - e() = 0$ 的路径就是关键路径，所以关键路径为 $a_{0 \to 1}$、$a_{1 \to 2}$、$a_{2 \to 3}$、$a_{3 \to 5}$，如下图所示（粗线表示），长度为 $4 + 5 + 4 + 3 = 16$。`,
        L``,
        L`<img src="/data/exams/exam-408-2011/imgs/ed33565d6fca309f5f2b1f3f2822e6f6fff8bc9600703407c15f2b2c9fa088f4.jpg" alt="答案配图">`,
      ),
    },
  },
  // ── os-457 页式存取 ──
  {
    file: '2026王道操作系统_exam.json',
    id: 'textbook-os-457',
    set: { status: 'needs_review' },
    note: '被截断的算式按题意重建（2×1.5μs=3μs；快表 1.725μs），待人工复核',
    fieldReplace: [
      {
        field: 'explanation',
        // 幂等：仅当 $$ 后尚未跟公式时才插入（负向前瞻防止重复应用导致内容翻倍）
        findRegex: /即实现一次页面访问的存取时间是\n\$\$(?!\n1\.5)/,
        replace: lines(
          L`即实现一次页面访问的存取时间是`,
          L`$$`,
          L`1.5\mu\mathrm{s} + 1.5\mu\mathrm{s} = 3\mu\mathrm{s}`,
          L`$$`,
          L`2）若系统有快表且其平均命中率为 $85\%$，而页表项在快表中的查找时间可忽略不计，则命中快表时只需访问主存一次，未命中时需访问主存两次，此时的存取时间为`,
          L`$$`,
          L`0.85 \times 1.5\mu\mathrm{s} + 0.15 \times (1.5\mu\mathrm{s} + 1.5\mu\mathrm{s}) = 1.725\mu\mathrm{s}`,
          L`$$`,
        ),
      },
    ],
  },
  // ── cn-159 滑动窗口 ──
  {
    file: '2026王道计算机网络_exam.json',
    id: 'textbook-cn-159',
    set: { status: 'needs_review' },
    note: '被截断的算式按题意重建（x≥26、序号 5 位、利用率 100%），待人工复核',
    fieldReplace: [
      {
        field: 'explanation',
        find: lines(
          L`$$`,
          L`\mathrm{RTT} = 2 5 0 \times 2 = 5 0 0 \mathrm{ms} = 0. 5 \mathrm{s。}`,
          L`$$`,
        ),
        replace: lines(
          L`$$`,
          L`\mathrm{RTT} = 250\mathrm{ms} \times 2 = 500\mathrm{ms} = 0.5\mathrm{s}`,
          L`$$`,
        ),
      },
      {
        field: 'explanation',
        // 幂等：仅当 $$ 后尚未跟公式时才插入
        findRegex: /设发送窗口等于 x，则\n\$\$(?!\nx \\cdot)/,
        replace: lines(
          L`设发送窗口等于 x，则`,
          L`$$`,
          L`x \cdot 0.02\mathrm{s} \geqslant 0.02\mathrm{s} + 0.5\mathrm{s} \quad \Rightarrow \quad x \geqslant 26`,
          L`$$`,
          L`即发送窗口至少为 26。帧序号位数 $k$ 需满足 $2^{k} - 1 \geqslant 26$，故帧的序号至少为 5 位，此时信道利用率达到 $100\%$。`,
        ),
      },
    ],
  },
  // ── os-544 / cn-063 缺失的 B 选项（解析语义重建）──
  {
    file: '2026王道操作系统_exam.json',
    id: 'textbook-os-544',
    set: { status: 'needs_review' },
    note: 'B 选项文本按解析语义重建，待人工复核',
    fieldReplace: [],
  },
  {
    file: '2026王道计算机网络_exam.json',
    id: 'textbook-cn-063',
    set: { status: 'needs_review' },
    note: 'B 选项文本按解析语义重建，待人工复核',
    fieldReplace: [],
  },
  // ── 数学卷结构题 ──
  {
    file: '2015年考研数学（二）真题_exam.json',
    id: 'exam-2015年考研数学（二）真题-005',
    note: '偏导值数学确定 (0,-1/2)；原选项仅存残片，转 short-answer',
    set: {
      type: 'short-answer',
      answer: L`$\left.\frac{\partial f}{\partial u}\right|_{(1,1)} = 0$，$\left.\frac{\partial f}{\partial v}\right|_{(1,1)} = -\frac{1}{2}$`,
      explanation: L`令 $u = x + y$，$v = \frac{y}{x}$，解得 $x = \frac{u}{1+v}$，$y = \frac{uv}{1+v}$，代入得 $f(u,v) = x^2 - y^2 = \frac{u^2(1-v)}{1+v}$。故 $\frac{\partial f}{\partial u} = \frac{2u(1-v)}{1+v}$，在 $(u,v)=(1,1)$ 处为 $0$；$\frac{\partial f}{\partial v} = -\frac{2u^2}{(1+v)^2}$，在 $(u,v)=(1,1)$ 处为 $-\frac{1}{2}$。`,
    },
  },
  {
    file: '2016年考研数学（二）真题_exam.json',
    id: 'exam-2016年考研数学（二）真题-004',
    set: {
      status: 'needs_review',
      options: [
        'A.一个极小值点和两个极大值点',
        'B.两个极小值点和一个极大值点',
        'C.两个极小值点和两个极大值点',
        'D.三个极小值点和一个极大值点',
      ],
    },
    note: '选项按 2016 真题重建；答案 B；题干引用的导数图像仍缺失，待补图',
  },
  {
    file: '2017年考研数学（二）真题_exam.json',
    id: 'exam-2017年考研数学（二）真题-001',
    note: '连续性条件 ab=1/2（答案 A）；原 answer 字段为其他题的极值内容，予以清除；题干尾部截断修复',
    fieldReplace: [
      {
        field: 'question',
        find: L`在 $x = 0$ 处连续，则若函数`,
        replace: L`在 $x = 0$ 处连续，则（）。`,
      },
    ],
    set: { answer: 'A' },
  },
  {
    file: '2017年考研数学（二）真题_exam.json',
    id: 'exam-2017年考研数学（二）真题-006',
    set: { status: 'needs_review' },
    note: '缺图缺选项（速查 PDF 未含），保留现状待从真题 PDF 补齐',
  },
  {
    file: '2018年考研数学（二）真题_exam.json',
    id: 'exam-2018年考研数学（二）真题-006',
    note: '积分交换次序结果数学确定；原选项丢失，转 short-answer',
    set: {
      type: 'short-answer',
      answer: L`$\int_{0}^{1} \mathrm{d}y \int_{-y}^{y} (1-xy)\,\mathrm{d}x + \int_{1}^{2} \mathrm{d}y \int_{-\sqrt{2-y}}^{\sqrt{2-y}} (1-xy)\,\mathrm{d}x$`,
      explanation: L`积分区域 $D$：$-1 \leqslant x \leqslant 0$ 时 $-x \leqslant y \leqslant 2-x^2$；$0 \leqslant x \leqslant 1$ 时 $x \leqslant y \leqslant 2-x^2$。按 $y$ 先积分：当 $0 \leqslant y \leqslant 1$ 时 $-y \leqslant x \leqslant y$；当 $1 \leqslant y \leqslant 2$ 时 $-\sqrt{2-y} \leqslant x \leqslant \sqrt{2-y}$。故交换次序后为上式。`,
    },
  },
];

// ─────────────────────────── 3. 王道 md 回填 ───────────────────────────

const WANGDAO_MD: Record<string, string[]> = {
  '2026王道操作系统_exam.json': ['2026操作系统_removed_cropped-compressed.pdf-1daa5888-e09c-43b3-b249-bf778ca8f78a', '2026操作系统_removed_cropped-compressed.pdf-a5e9cbd6-05f7-4d12-aa87-c238c7b8b2e8'],
  '2026王道数据结构_exam.json': ['2026数据结构.pdf-28109134-3f35-4c07-90ce-bb6285279b9d', '2026数据结构.pdf-39428177-716a-4ed2-8d87-69d9ef89ba21'],
  '2026王道计算机组成原理_exam.json': ['2026计算机组成原理-.pdf-27d4a108-7756-435c-aea9-4a2b910da7e8', '2026计算机组成原理-.pdf-e935472b-8867-4744-bdad-52e212900220'],
  '2026王道计算机网络_exam.json': ['2026计算机网络-compressed_removed_cropped.pdf-086c6268-d6e8-4583-a5b5-86e6159e0dca', '2026计算机网络-compressed_removed_cropped.pdf-d95c65a8-d719-4d50-846b-8e241fa6bdcd'],
};

// 解析错位、需要用 md 原文覆盖 explanation 的题
const EXPLANATION_MISALIGNED = new Set([
  'textbook-os-325', 'textbook-os-326', 'textbook-os-327', 'textbook-os-328',
  'textbook-os-329', 'textbook-os-330', 'textbook-os-331', 'textbook-os-332',
  'textbook-ds-200', 'textbook-ds-201', 'textbook-ds-202', 'textbook-ds-709', 'textbook-ds-758',
]);

interface MdAnswerEntry { num: string; answer: string; explanation: string; }
interface MdDoc { lines: string[]; }

function loadMdDocs(file: string): MdDoc[] {
  const dirs = WANGDAO_MD[file];
  if (!dirs) return [];
  const docs: MdDoc[] = [];
  for (const d of dirs) {
    const p = path.join(DIR, d, 'full.md');
    if (fs.existsSync(p)) docs.push({ lines: fs.readFileSync(p, 'utf8').split(/\r?\n/) });
  }
  return docs;
}

const norm = (s: string) => s.replace(/\s+/g, '').replace(/^【[^】]*】/, '');

/** 在 md 中定位题目行（题号 + 题干前缀匹配），返回 {num, doc, line} */
function findQuestionInMd(docs: MdDoc[], q: Q): { num: string; doc: MdDoc; line: number } | null {
  const head = norm(String(q.question).split('\n')[0] ?? '').slice(0, 16);
  if (head.length < 8) return null;
  let best: { num: string; doc: MdDoc; line: number; score: number } | null = null;
  for (const doc of docs) {
    for (let i = 0; i < doc.lines.length; i++) {
      const m = doc.lines[i]!.match(/^(\d{1,2})\.\s*(.+)$/);
      if (!m) continue;
      const mdHead = norm(m[2]!).slice(0, 16);
      // 计算公共前缀长度
      let common = 0;
      while (common < Math.min(head.length, mdHead.length) && head[common] === mdHead[common]) common++;
      if (common >= 10 && (!best || common > best.score)) {
        best = { num: m[1]!, doc, line: i, score: common };
      }
    }
  }
  return best;
}

/**
 * 解析一个「答案与解析」小节内的条目。
 * 条目格式两种：`## 01. C`（带前缀）和 `01. C`（裸行）；
 * 子标题（`## 一、单项选择题`）重置状态；
 * 条目答案部分必须以字母/①/【 开头，避免把解析里的 "3. 5ns" 误认为条目。
 */
function parseAnswerSection(doc: MdDoc, startLine: number, wantNum: string): MdAnswerEntry | null {
  let cur: MdAnswerEntry | null = null;
  for (let j = startLine + 1; j < doc.lines.length; j++) {
    const line = doc.lines[j]!;
    if (/^## [0-9]+\.[0-9]+\.[0-9]+\s/.test(line)) break; // 下一个大节
    if (/^#{0,4}\s*[一二三四五六七八九十]+、/.test(line)) { cur = null; continue; } // 子小节重置
    const em = line.match(/^(?:#{1,4}\s+)?(\d{1,2})\.\s*(.+)$/);
    if (em && /^[+＋\s]*[A-D①【]/.test(em[2]!.trim())) {
      if (cur && cur.num === wantNum) return cur;
      cur = { num: em[1]!, answer: em[2]!.trim(), explanation: '' };
    } else if (cur) {
      const text = line.replace(/^#{1,4}\s*/, '');
      if (text.trim()) cur.explanation += (cur.explanation ? '\n' : '') + text.trim();
    }
  }
  return cur && cur.num === wantNum ? cur : null;
}

/** 从题目位置向后（同 doc）或按章节号跨 doc 找答案条目 */
function findAnswerEntry(docs: MdDoc[], q: Q): MdAnswerEntry | null {
  const loc = findQuestionInMd(docs, q);
  if (!loc) return null;

  // 1) 同 doc 中向后找最近的答案小节
  for (let i = loc.line + 1; i < loc.doc.lines.length; i++) {
    const m = loc.doc.lines[i]!.match(/^## ([0-9.]+) 答案与解析/);
    if (!m) continue;
    const entry = parseAnswerSection(loc.doc, i, loc.num);
    if (entry) return entry;
    break;
  }

  // 2) 题干与答案区可能分属两个解析副本：回溯章节号（如 4.3），跨 doc 找同名答案小节
  let chapter = '';
  for (let i = loc.line; i >= 0; i--) {
    const m = loc.doc.lines[i]!.match(/^#{2,4}\s*(\d+\.\d+)/);
    if (m) { chapter = m[1]!; break; }
  }
  if (chapter) {
    for (const doc of docs) {
      for (let i = 0; i < doc.lines.length; i++) {
        if (new RegExp(`^## ${chapter.replace('.', '\\.')}\\.\\d+ 答案与解析`).test(doc.lines[i]!)) {
          const entry = parseAnswerSection(doc, i, loc.num);
          if (entry) return entry;
        }
      }
    }
  }
  return null;
}

/** 解析题目行之后的选项行 */
function findOptionsInMd(docs: MdDoc[], q: Q): string[] | null {
  const loc = findQuestionInMd(docs, q);
  if (!loc) return null;
  const opts: string[] = [];
  for (let i = loc.line + 1; i < Math.min(loc.line + 30, loc.doc.lines.length); i++) {
    const line = loc.doc.lines[i]!.trim();
    if (!line) continue;
    if (/^\d{1,2}\.\s/.test(line) || /^## /.test(line)) break;
    const om = line.match(/^([A-Z])[.、．]\s*(.+?)(?:\s{2,})?$/);
    if (om) opts.push(`${om[1]}.${om[2]!.trim()}`);
    else break;
  }
  return opts.length ? opts : null;
}

function mdToHtml(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\(([^)]+)\)/g, '<img src="$1">')
    .replace(/\r/g, '');
}

function backfillWangdao(file: string, qs: Q[], docs: MdDoc[]): void {
  for (const q of qs) {
    if (q.type !== 'choice' && q.type !== 'short-answer') continue;
    const ans = String(q.answer ?? '').trim();
    const opts = (q.options || []).map(String);
    const letters = opts.map((o) => (o.match(/^\s*([A-Z])/) || [])[1]).filter(Boolean);
    const answerBroken = q.type === 'choice' && (!ans || (letters.length > 0 && !letters.includes(ans.charAt(0))));
    const explEmpty = !String(q.explanation || '').trim();
    const saNoAnswer = q.type === 'short-answer' && !ans;
    if (!answerBroken && !saNoAnswer && !explEmpty) continue;

    const entry = findAnswerEntry(docs, q);
    if (!entry) {
      if (answerBroken) miss(`${file} | ${q.id} | md 中未定位到答案条目`);
      // md 未命中时，简答题用已有解析兜底作为参考答案（保证评分接口有参考内容）
      if (saNoAnswer && String(q.explanation || '').trim()) {
        q.answer = String(q.explanation);
        log(file, q.id, 'fallback:sa-answer←explanation');
      }
      continue;
    }
    const mdAnswer = entry.answer
      .replace(/^【[^】]*】/, '')
      .replace(/^[+＋\s]+/, '')
      .replace(/[。.]\s*$/, '')
      .trim();
    const answerLetters = (mdAnswer.match(/[A-Z]/g) || []).length;
    if (answerBroken && answerLetters === 0) {
      miss(`${file} | ${q.id} | md 答案无字母: ${JSON.stringify(mdAnswer.slice(0, 30))}`);
      continue;
    }

    // 简答题缺参考答案：md 条目正文（【解答】后的完整解答）即为参考答案，
    // 评分接口 (useScoringStore.scoreEssay) 以 question.answer 作为参考答案传给后端
    if (saNoAnswer) {
      if (entry.explanation.trim()) {
        q.answer = mdToHtml(entry.explanation);
        log(file, q.id, `backfill:sa-answer ${entry.explanation.length} chars`);
      } else if (String(q.explanation || '').trim()) {
        q.answer = String(q.explanation);
        log(file, q.id, 'fallback:sa-answer←explanation');
      }
      continue; // 选项恢复只针对选择题
    }

    // 多空题（多个字母）→ short-answer；单选 → choice
    if (answerBroken) {
      if (answerLetters > 1) {
        q.type = 'short-answer';
        q.answer = mdAnswer;
        log(file, q.id, `backfill:answer(multi) type→short-answer "${mdAnswer.slice(0, 30)}"`);
      } else {
        q.answer = mdAnswer.charAt(0);
        log(file, q.id, `backfill:answer "${q.answer}"`);
      }
    }
    if ((explEmpty || EXPLANATION_MISALIGNED.has(q.id)) && entry.explanation.trim()) {
      q.explanation = mdToHtml(entry.explanation);
      log(file, q.id, explEmpty ? 'backfill:explanation(空解析回填)' : 'backfill:explanation(替换错位/空解析)');
    }
    // 选项恢复：md 中选项数多于当前时采用 md
    if (answerBroken) {
      const mdOpts = findOptionsInMd(docs, q);
      if (mdOpts && mdOpts.length > opts.length) {
        q.options = mdOpts;
        log(file, q.id, `backfill:options ${opts.length}→${mdOpts.length}`);
      }
    }
  }
}

// ─────────────────────────── 4. 主流程 ───────────────────────────

function processFile(file: string, docsCache: Map<string, MdDoc[]>): boolean {
  const p = path.join(DIR, file);
  const raw = fs.readFileSync(p, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const j = JSON.parse(raw);
  const qs: Q[] = Array.isArray(j) ? j : (j.questions || j['questions']);
  if (!Array.isArray(qs)) return false;
  const before = JSON.stringify(qs);

  // 规则清理
  for (const q of qs) ruleClean(q, file);

  // 定向修复
  const byId = new Map(qs.map((q) => [q.id, q]));
  for (const fix of CURATED) {
    if (fix.file !== file) continue;
    if (fix.id === '*') {
      for (const q of qs) applyCurated(fix, q, file, true);
    } else {
      const q = byId.get(fix.id);
      if (!q) { miss(`${file} | ${fix.id} | 未找到题目`); continue; }
      applyCurated(fix, q, file, false);
    }
  }

  // 王道回填
  if (WANGDAO_MD[file]) {
    let docs = docsCache.get(file);
    if (!docs) { docs = loadMdDocs(file); docsCache.set(file, docs); }
    backfillWangdao(file, qs, docs);
  }

  // 专属于王道修复的两处 B 选项（依赖解析文本）
  applyMissingOptions(file, byId);

  // 兜底规则 1：解析为空但答案非空（且答案是一段完整解法而非单个字母）→ 解析回退为答案内容
  // （2009/2025 年 408 大题导入时未拆分"答案/解析"，答案区已含完整解法）
  for (const q of qs) {
    if (!String(q.explanation || '').trim() && String(q.answer || '').trim().length > 30) {
      q.explanation = String(q.answer);
      log(file, q.id, 'fallback:explanation←answer');
    }
  }

  // 兜底规则 2：408 主观题缺 answer 但解析完整 → 参考答案回退为解析
  // （评分接口以 answer 作为参考答案；英二写作/翻译无标准答案，不适用）
  if (/计算机统考/.test(file)) {
    for (const q of qs) {
      if (!String(q.answer || '').trim() && String(q.explanation || '').trim()) {
        q.answer = String(q.explanation);
        log(file, q.id, 'fallback:answer←explanation');
      }
    }
  }

  const after = JSON.stringify(qs);
  if (before === after) return false;

  if (APPLY) {
    const backupDir = path.join(DIR, '_backup', 'fix_2026-08-30');
    fs.mkdirSync(backupDir, { recursive: true });
    const backupPath = path.join(backupDir, file);
    if (!fs.existsSync(backupPath)) fs.copyFileSync(p, backupPath);
    fs.writeFileSync(p, JSON.stringify(qs, null, 2).replace(/\n/g, eol));
  }
  return true;
}

function applyCurated(fix: CuratedFix, q: Q, file: string, isWildcard: boolean): void {
  let touched = false;
  for (const fr of fix.fieldReplace || []) {
    let replaced = false;
    if (typeof q[fr.field] === 'string') {
      const cur = q[fr.field] as string;
      if (fr.findRegex) {
        if (fr.findRegex.test(cur)) {
          // 用函数形式替换：替换串中的 $$/$1 等在字符串形式下具有特殊语义
          q[fr.field] = cur.replace(fr.findRegex, () => fr.replace);
          replaced = true;
        }
      } else if (fr.find && cur.includes(fr.find)) {
        q[fr.field] = cur.split(fr.find).join(fr.replace);
        replaced = true;
      }
    }
    if (replaced) {
      touched = true;
      log(file, q.id, `curated:${fr.field}`);
    } else if (!isWildcard) {
      miss(`${file} | ${q.id} | ${fr.field} | find 不存在: ${JSON.stringify((fr.find || String(fr.findRegex)).slice(0, 50))}`);
    }
  }
  if (fix.set) {
    Object.assign(q, fix.set);
    touched = true;
    log(file, q.id, `curated:set {${Object.keys(fix.set).join(',')}}`);
  }
  if (touched && fix.note) log(file, q.id, `note: ${fix.note}`);
}

/** os-544 / cn-063 的 B 选项（解析语义重建） */
function applyMissingOptions(file: string, byId: Map<string, Q>): void {
  const os = byId.get('textbook-os-544');
  if (os && file === '2026王道操作系统_exam.json') {
    const opts = (os.options || []).map(String);
    if (!opts.some((o) => o.startsWith('B'))) {
      opts.splice(1, 0, 'B.将文件的当前控制信息（如inode、时间戳等元数据）从内存写回磁盘');
      os.options = opts;
      log(file, os.id, 'restore:option B');
    }
  }
  const cn = byId.get('textbook-cn-063');
  if (cn && file === '2026王道计算机网络_exam.json') {
    const opts = (cn.options || []).map(String);
    if (!opts.some((o) => o.startsWith('B'))) {
      opts.splice(1, 0, 'B.无需传输额外的时钟信息，可实现收发双方的时钟同步');
      cn.options = opts;
      log(file, cn.id, 'restore:option B');
    }
  }
}

function main(): void {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('_exam.json')).sort();
  const docsCache = new Map<string, MdDoc[]>();
  let changed = 0;
  for (const f of files) {
    try {
      if (processFile(f, docsCache)) changed++;
    } catch (e) {
      miss(`${f} | 处理异常: ${(e as Error).message}`);
    }
  }
  console.log(`mode: ${APPLY ? 'APPLY' : 'DRY-RUN'} | files changed: ${changed}/${files.length} | actions: ${changes.length} | misses: ${misses.length}`);
  if (misses.length) {
    console.log('\n=== 未命中/待人工 ===');
    misses.forEach((m) => console.log('  -', m));
  }
  fs.mkdirSync(path.join(DIR, '..', '..', '..', '.zcode'), { recursive: true });
  fs.writeFileSync(path.join(DIR, '..', '..', '..', '.zcode', 'repair-report.json'), JSON.stringify({ changes, misses }, null, 1));
}

main();
