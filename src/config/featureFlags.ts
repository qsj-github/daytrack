/**
 * 功能开关配置
 * 上线前可通过此文件快速启用/禁用功能
 */

export const FEATURE_FLAGS = {
  /** 付费/Pro 功能入口（暂不做支付功能，保持 false；开启前需先实现后端支付/激活接口） */
  ENABLE_PAYMENT: false,
  /** AI 功能总开关（后端故障时可一键关闭） */
  ENABLE_AI: true,
  /** 用户数据导出功能 */
  ENABLE_DATA_EXPORT: true,
  /** 用户账户删除功能 */
  ENABLE_ACCOUNT_DELETION: true,
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;
