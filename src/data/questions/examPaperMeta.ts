/**
 * 408 真题整卷元数据（2009-2025，17 套）
 *
 * 用途：真题整卷仿真模考的卷面分值/科目分布唯一事实源（Source of Truth）。
 *
 * 分值来源（三层校验）：
 * 1. 题干分值标注（如"（13分）"）— 12/17 套可直接解析，且合计恰为 70 分
 * 2. 2012/2016 原卷无题干分值标注，经真题解析资料逐题查证：
 *    - 2012: 41=10 42=13 43=10 44=13 45=7 46=8 47=9（各小问分值求和交叉验证）
 *    - 2016: 41=9 42=8 43=15 44=9 45=14 46=6 47=9（原卷 PDF 题干标注）
 * 3. 2014-45=11、2015-47 等按"各科大题总分恒定（ds23/co23/os15/cn9）"算术配平
 *
 * 大题科目分布存在年份例外（不可假设 41-42ds/43-44co/45-46os/47cn 恒定）：
 * - 2014: 43 为网络题，42 为数据结构×网络综合
 * - 2016: 41 为网络题，42/43 为数据结构
 * - 2018: 42 为数据结构×网络综合；单选边界亦不同（DS 1-10 / CN 32-40）
 * - 2019: 43/44 为操作系统（PV、磁盘），45/46 为组成原理
 * - 2020: 大题编号 40-46（原卷 40 题单选数据缺失，满分 148）
 * - 2023-46: 操作系统（I/O 管理）——题库 nodeId 误标 co，此处以科目配平为准
 * - 2025-44: 组成原理（机器码/除法器，43 题延续）——nodeId 误标 os，同上
 */

export type ExamSubjectArea = 'ds' | 'co' | 'os' | 'cn';

export const SUBJECT_AREA_NAMES: Record<ExamSubjectArea, string> = {
  ds: '数据结构',
  co: '组成原理',
  os: '操作系统',
  cn: '计算机网络',
};

/** 单选题每题分值 */
export const CHOICE_SCORE = 2;
/** 标准考试时长（分钟） */
export const EXAM_TIME_LIMIT_MINUTES = 180;

export interface EssayMetaEntry {
  /** 题号（= 题目 id 尾号，如 41） */
  no: number;
  /** 满分 */
  score: number;
  /** 所属科目 */
  subject: ExamSubjectArea;
}

export interface ChoiceBounds {
  ds: [number, number];
  co: [number, number];
  os: [number, number];
  cn: [number, number];
}

export interface ExamPaperMeta {
  year: number;
  examId: string;
  /** 大题分值与科目（题号 = 题目 id 尾号） */
  essays: EssayMetaEntry[];
  /** 单选分科边界（近似：个别题目存在交错，展示时标注"近似"） */
  choiceBounds: ChoiceBounds;
  /** 卷面满分（正常 150；2020 缺 1 道单选为 148） */
  fullScore: number;
  /** 缺题/特殊说明 */
  note?: string;
}

const STANDARD_BOUNDS: ChoiceBounds = {
  ds: [1, 11], co: [12, 22], os: [23, 32], cn: [33, 40],
};

/** [题号, 满分, 科目] */
type EssayRow = [number, number, ExamSubjectArea];

function buildMeta(
  year: number,
  essays: EssayRow[],
  choiceBounds: ChoiceBounds = STANDARD_BOUNDS,
  extra?: { fullScore?: number; note?: string },
): ExamPaperMeta {
  return {
    year,
    examId: `exam-408-${year}`,
    essays: essays.map(([no, score, subject]) => ({ no, score, subject })),
    choiceBounds,
    fullScore: extra?.fullScore ?? 150,
    note: extra?.note,
  };
}

/** 标准大题布局：41-42 ds / 43-44 co / 45-46 os / 47 cn */
function standardEssays(s41: number, s42: number, s43: number, s44: number, s45: number, s46: number, s47: number): EssayRow[] {
  return [
    [41, s41, 'ds'], [42, s42, 'ds'],
    [43, s43, 'co'], [44, s44, 'co'],
    [45, s45, 'os'], [46, s46, 'os'],
    [47, s47, 'cn'],
  ];
}

const PAPER_META_BY_YEAR: Record<number, ExamPaperMeta> = {
  2009: buildMeta(2009, standardEssays(10, 15, 8, 13, 7, 8, 9)),
  2010: buildMeta(2010, standardEssays(10, 13, 11, 12, 7, 8, 9)),
  2011: buildMeta(2011, standardEssays(8, 15, 11, 12, 8, 7, 9)),
  2012: buildMeta(2012, standardEssays(10, 13, 10, 13, 7, 8, 9)),
  2013: buildMeta(2013, standardEssays(13, 10, 9, 14, 7, 8, 9)),
  // 2014: 43 为网络题；44-45 为组成原理（45 与 44 同机续题）；46-47 为操作系统
  2014: buildMeta(2014, [
    [41, 13, 'ds'], [42, 10, 'ds'], [43, 9, 'cn'],
    [44, 12, 'co'], [45, 11, 'co'],
    [46, 6, 'os'], [47, 9, 'os'],
  ]),
  2015: buildMeta(2015, standardEssays(15, 8, 13, 10, 9, 6, 9)),
  // 2016: 41 为网络题（TCP），42/43 为数据结构
  2016: buildMeta(2016, [
    [41, 9, 'cn'], [42, 8, 'ds'], [43, 15, 'ds'],
    [44, 9, 'co'], [45, 14, 'co'],
    [46, 6, 'os'], [47, 9, 'os'],
  ]),
  2017: buildMeta(2017, standardEssays(15, 8, 13, 10, 7, 8, 9)),
  // 2018: 42 为 ds×cn 综合（光通信骨干网）；单选 DS 1-10、CN 32-40
  2018: buildMeta(2018, standardEssays(13, 12, 8, 15, 8, 7, 7), {
    ds: [1, 10], co: [11, 21], os: [22, 31], cn: [32, 40],
  }),
  // 2019: 43/44 为操作系统（哲学家 PV、磁盘调度），45/46 为组成原理（f(n) 机器码续题）
  2019: buildMeta(2019, [
    [41, 13, 'ds'], [42, 10, 'ds'],
    [43, 8, 'os'], [44, 7, 'os'],
    [45, 16, 'co'], [46, 7, 'co'],
    [47, 9, 'cn'],
  ]),
  // 2020: 原卷第 40 题（网络单选）数据缺失，大题编号前移为 40-46
  2020: buildMeta(2020, [
    [40, 13, 'ds'], [41, 10, 'ds'],
    [42, 13, 'co'], [43, 10, 'co'],
    [44, 7, 'os'], [45, 8, 'os'],
    [46, 9, 'cn'],
  ], { ds: [1, 11], co: [12, 22], os: [23, 32], cn: [33, 39] }, {
    fullScore: 148,
    note: '原卷第 40 题（网络单选）数据缺失，本卷满分 148',
  }),
  2021: buildMeta(2021, standardEssays(15, 8, 15, 8, 7, 8, 9)),
  2022: buildMeta(2022, standardEssays(13, 10, 15, 8, 7, 8, 9)),
  // 2023-46 为操作系统（I/O 系统调用），题库 nodeId 误标 co
  2023: buildMeta(2023, standardEssays(13, 10, 14, 9, 7, 8, 9)),
  2024: buildMeta(2024, standardEssays(13, 10, 13, 10, 7, 8, 9)),
  // 2025-47=9 按总盘 70 配平；2025-44 为组成原理（43 题机器码续题），nodeId 误标 os
  2025: buildMeta(2025, standardEssays(13, 10, 12, 9, 8, 9, 9)),
};

/** 所有可整卷模考的年份（升序） */
export function getRealExamYears(): number[] {
  return Object.keys(PAPER_META_BY_YEAR).map(Number).sort((a, b) => a - b);
}

export function getPaperMeta(year: number): ExamPaperMeta | undefined {
  return PAPER_META_BY_YEAR[year];
}

export function getEssayMeta(meta: ExamPaperMeta, no: number): EssayMetaEntry | undefined {
  return meta.essays.find(e => e.no === no);
}

/** 从题目 id 解析真实题号（如 'exam-408-2022…-041' → 41） */
export function getQuestionNo(questionId: string): number {
  const tail = questionId.match(/-(\d{1,3})$/)?.[1];
  return tail ? parseInt(tail, 10) : 0;
}

const VALID_AREA_PREFIXES = new Set(['ds', 'co', 'os', 'cn']);

function isSubjectArea(v: string | undefined): v is ExamSubjectArea {
  return !!v && VALID_AREA_PREFIXES.has(v);
}

/**
 * 单选题科目归属：nodeId 前缀优先，无映射或前缀非法时按元数据边界兜底（近似）。
 */
export function getChoiceSubjectArea(questionNo: number, nodeId: string | undefined, meta: ExamPaperMeta): ExamSubjectArea {
  const prefix = nodeId?.split('-')[0];
  if (isSubjectArea(prefix)) return prefix;
  const { choiceBounds: b } = meta;
  if (questionNo >= b.ds[0] && questionNo <= b.ds[1]) return 'ds';
  if (questionNo >= b.co[0] && questionNo <= b.co[1]) return 'co';
  if (questionNo >= b.os[0] && questionNo <= b.os[1]) return 'os';
  return 'cn';
}

/** 大题科目归属：元数据为准（含年份例外与 nodeId 勘误），查不到回退 nodeId/标准布局 */
export function getEssaySubjectArea(questionNo: number, nodeId: string | undefined, meta: ExamPaperMeta): ExamSubjectArea {
  const essay = getEssayMeta(meta, questionNo);
  if (essay) return essay.subject;
  const prefix = nodeId?.split('-')[0];
  if (isSubjectArea(prefix)) return prefix;
  return questionNo <= 42 ? 'ds' : questionNo <= 44 ? 'co' : questionNo <= 46 ? 'os' : 'cn';
}
