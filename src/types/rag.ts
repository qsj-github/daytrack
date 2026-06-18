/**
 * RAG (Retrieval-Augmented Generation) 类型定义
 * 前端 RAG 服务层的类型系统
 */

// ==================== 文档类型 ====================

/** RAG 文档基础类型 */
export interface RAGDocument {
  id: string;                    // 文档唯一标识
  content: string;               // 文档内容
  metadata: RAGDocumentMetadata; // 文档元数据
  embedding?: number[];          // 文档向量（可选，用于本地计算）
}

/** 文档元数据 */
export interface RAGDocumentMetadata {
  source: string;                // 来源标识（如文件路径、URL）
  title?: string;                // 文档标题
  category?: string;             // 文档分类
  tags?: string[];               // 标签列表
  createdAt?: number;            // 创建时间戳
  updatedAt?: number;            // 更新时间戳
  chunkIndex?: number;           // 分块索引（用于大文档分块）
  totalChunks?: number;          // 总分块数
  [key: string]: unknown;        // 扩展字段
}

// ==================== 检索结果类型 ====================

/** 单条检索结果 */
export interface RAGSearchResult {
  document: RAGDocument;         // 匹配的文档
  score: number;                 // 相似度分数 (0-1)
  distance?: number;             // 向量距离（可选）
  highlights?: string[];         // 高亮片段
}

/** 检索响应 */
export interface RAGSearchResponse {
  results: RAGSearchResult[];    // 检索结果列表
  total: number;                 // 总匹配数
  query: string;                 // 原始查询
  processingTime: number;        // 处理耗时（毫秒）
}

// ==================== 过滤条件类型 ====================

/** 过滤操作符 */
export type RAGFilterOperator = 
  | 'eq'       // 等于
  | 'neq'      // 不等于
  | 'gt'       // 大于
  | 'gte'      // 大于等于
  | 'lt'       // 小于
  | 'lte'      // 小于等于
  | 'in'       // 在列表中
  | 'nin'      // 不在列表中
  | 'contains' // 包含（用于数组或字符串）
  | 'exists';  // 字段存在

/** 单个过滤条件 */
export interface RAGFilter {
  field: string;                 // 过滤字段（支持嵌套路径，如 metadata.category）
  operator: RAGFilterOperator;   // 操作符
  value: unknown;                // 过滤值
}

/** 过滤条件组合 */
export interface RAGFilterGroup {
  logic: 'and' | 'or';          // 逻辑运算符
  filters: (RAGFilter | RAGFilterGroup)[];  // 支持嵌套
}

// ==================== 配置类型 ====================

/** RAG 服务配置 */
export interface RAGConfig {
  baseUrl: string;               // API 基础 URL
  apiKey?: string;               // API 密钥（可选）
  topK: number;                  // 返回结果数量
  threshold: number;             // 相似度阈值 (0-1)
  includeEmbedding: boolean;     // 是否返回向量
  timeout: number;               // 请求超时（毫秒）
  retryCount: number;            // 重试次数
  retryDelay: number;            // 重试延迟（毫秒）
}

/** 缓存配置 */
export interface RAGCacheConfig {
  enabled: boolean;              // 是否启用缓存
  ttl: number;                   // 缓存过期时间（毫秒）
  maxSize: number;               // 最大缓存条目数
  dbName: string;                // IndexedDB 数据库名称
  storeName: string;             // IndexedDB 存储名称
}

// ==================== 批量操作类型 ====================

/** 批量检索请求 */
export interface RAGBatchSearchRequest {
  queries: string[];             // 查询列表
  filters?: RAGFilterGroup;      // 共享过滤条件
  topK?: number;                 // 每个查询的结果数
}

/** 批量检索响应 */
export interface RAGBatchSearchResponse {
  results: RAGSearchResponse[];  // 每个查询的结果
  totalProcessingTime: number;   // 总处理耗时
}

/** 批量文档操作 */
export interface RAGBatchDocumentRequest {
  operation: 'index' | 'update' | 'delete';
  documents: RAGDocument[];
}

/** 批量操作响应 */
export interface RAGBatchDocumentResponse {
  success: number;               // 成功数量
  failed: number;                // 失败数量
  errors?: Array<{
    documentId: string;
    error: string;
  }>;
}

// ==================== Hook 类型 ====================

/** useRAGSearch 返回类型 */
export interface RAGSearchHook {
  results: RAGSearchResult[];
  isLoading: boolean;
  error: Error | null;
  search: (query: string, filters?: RAGFilterGroup) => Promise<void>;
  clear: () => void;
}

/** useRAGContext 返回类型 */
export interface RAGContextHook {
  context: string;
  isLoading: boolean;
  error: Error | null;
  assembleContext: (query: string, options?: RAGContextOptions) => Promise<void>;
  clear: () => void;
}

/** 上下文组装选项 */
export interface RAGContextOptions {
  maxTokens?: number;            // 最大 token 数
  separator?: string;            // 文档分隔符
  includeMetadata?: boolean;     // 是否包含元数据
  filters?: RAGFilterGroup;      // 过滤条件
}
