/**
 * 科目相关常量
 * 统一管理科目ID、中文名、真题标识的映射关系
 * 避免硬编码字符串散落在各处导致不一致
 */

/** 王道科目ID → 中文名（记录里存的是中文名） */
export const SUBJECT_ID_TO_NAME: Record<string, string> = {
  'wangdao-structures': '数据结构',
  'wangdao-organization': '计算机组成原理',
  'wangdao-network': '计算机网络',
  'wangdao-os': '操作系统',
};

/** 中文名 → 王道科目ID（兼容ID直接传入，ID→ID自映射） */
export const SUBJECT_NAME_TO_ID: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(SUBJECT_ID_TO_NAME).map(([id, name]) => [name, id])
  ),
  ...SUBJECT_ID_TO_NAME, // ID→ID 自映射
};

/** 王道科目ID列表（按固定顺序） */
export const WANGDAO_SUBJECT_IDS = Object.keys(SUBJECT_ID_TO_NAME);

/** 408计算机统考真题的 subject 字段值 */
export const EXAM_408_SUBJECT = '408计算机统考';

/**
 * 闪卡收录科目白名单（question.subject 的实际取值，非科目ID）
 * 仅背诵记忆类科目：王道 4 门 + 408 真题；数学/英语等理解类科目不进闪卡
 */
export const FLASHCARD_SUBJECTS: readonly string[] = [
  ...Object.values(SUBJECT_ID_TO_NAME),
  EXAM_408_SUBJECT,
];

/** 408真题ID前缀（用于过滤真题源） */
export const EXAM_408_ID_PREFIX = 'exam-408-';

/**
 * 将科目ID转为中文名（用于匹配用户记录）
 * 若传入的已是中文名或未知ID，原样返回
 */
export function toSubjectName(subject: string): string {
  return SUBJECT_ID_TO_NAME[subject] ?? subject;
}

/**
 * 将中文名转为科目ID
 * 若传入的已是ID或未知中文名，原样返回
 */
export function toSubjectId(subject: string): string {
  return SUBJECT_NAME_TO_ID[subject] ?? subject;
}

/** 判断是否为408统考真题 */
export function isExam408(subject: string): boolean {
  return subject === EXAM_408_SUBJECT;
}

/** 判断是否为408真题ID */
export function isExam408Id(examId: string): boolean {
  return examId.startsWith(EXAM_408_ID_PREFIX);
}
