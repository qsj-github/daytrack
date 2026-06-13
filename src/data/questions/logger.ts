const isDev = import.meta.env?.DEV ?? true;

/** 题库模块日志工具——dev 详细，prod 只输出统计 */
export const qLog = {
  /** 开发环境：详细校验错误 */
  validationDetail(msg: string, ...args: unknown[]) {
    if (isDev) console.warn(`[题库校验] ${msg}`, ...args);
  },

  /** 开发+生产：统计信息（加载了多少、跳过了多少） */
  info(msg: string, ...args: unknown[]) {
    console.info(`[题库] ${msg}`, ...args);
  },

  /** 开发+生产：加载失败 */
  error(msg: string, ...args: unknown[]) {
    console.error(`[题库] ${msg}`, ...args);
  },
};
