# DayTrack RAG 系统文档

## 一、系统架构总览

```
┌─────────────────────────────────────────────────────────────────┐
│                         用户界面层                               │
│  KnowledgeQAPage.tsx / RelatedKnowledgePanel / KnowledgeQAPanel │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                       AI 增强服务层                              │
│  aiWithRAG.ts (出题/提示/问答) / aiExplanationWithRAG.ts (解析)  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                       RAG 服务层                                │
│  ragService.ts (检索) → ragCache.ts (缓存) → types.ts (类型)    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     后端 RAG 服务 (Python)                       │
│  FastAPI → embedding_service.py → chroma_service.py             │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
    ┌─────────────────┐             ┌─────────────────┐
    │  智谱 AI API    │             │    ChromaDB     │
    │  (Embedding)    │             │  (向量数据库)    │
    └─────────────────┘             └─────────────────┘
```

---

## 二、目录结构

```
DayTrack/
├── backend_rag/                    # 后端 RAG 服务 (Python)
│   ├── main.py                     # FastAPI 主服务
│   ├── config.py                   # 配置管理
│   ├── embedding_service.py        # Embedding 服务
│   ├── chroma_service.py           # ChromaDB 服务
│   ├── requirements.txt            # Python 依赖
│   ├── .env.example                # 环境变量示例
│   ├── tests/                      # 测试文件
│   └── README.md                   # 使用说明
│
├── src/
│   ├── services/
│   │   ├── rag/                    # 前端 RAG 服务层
│   │   │   ├── types.ts            # 类型定义
│   │   │   ├── ragService.ts       # 主服务
│   │   │   ├── ragCache.ts         # 缓存服务
│   │   │   ├── index.ts            # 导出入口
│   │   │   └── __tests__/          # 测试文件
│   │   ├── aiWithRAG.ts            # AI 增强服务
│   │   └── aiExplanationWithRAG.ts # AI 解析增强
│   │
│   ├── components/
│   │   └── rag/                    # RAG UI 组件
│   │       ├── RelatedKnowledgePanel.tsx
│   │       ├── KnowledgeQAPanel.tsx
│   │       └── index.ts
│   │
│   └── pages/
│       └── KnowledgeQAPage.tsx     # 知识问答页面
│
└── data_pipeline/
    └── rag_embed/                  # 数据预处理脚本
        ├── main.py                 # CLI 入口
        ├── chunker.py              # 文本分块器
        ├── uploader.py             # 数据上传器
        ├── requirements.txt
        └── tests/
```

---

## 三、工作流程

### 3.1 数据预处理流程

```
教材 PDF
    │
    ▼
MinerU 在线提取
    │
    ├──→ full.md (教材全文)
    ├──→ *_exam.json (题目数据)
    └──→ *_knowledge_tags.json (知识点标签)
            │
            ▼
    data_pipeline/rag_embed/
            │
            ├──→ chunker.py (文本分块)
            │       │
            │       ├── chunk_textbook()   # 教材分块
            │       ├── chunk_questions()  # 题目提取
            │       └── chunk_knowledge_tags()  # 知识点整理
            │
            └──→ uploader.py (数据上传)
                    │
                    └── batch_upload()  # 批量上传到后端
                            │
                            ▼
                    backend_rag/
                            │
                            ├──→ embedding_service.py
                            │       │
                            │       └── embed_texts()  # 文本转向量
                            │               │
                            │               └── 智谱 AI API
                            │
                            └──→ chroma_service.py
                                    │
                                    └── add_documents()  # 存储向量
                                            │
                                            └── ChromaDB
```

### 3.2 检索增强流程

```
用户输入问题
    │
    ▼
前端页面 (KnowledgeQAPage.tsx)
    │
    ▼
AI 增强服务 (aiWithRAG.ts)
    │
    ├──→ answerKnowledgeQuestion()  # 知识问答
    ├──→ generateQuestionsWithRAG() # AI 出题
    └──→ generateHintsWithRAG()     # AI 提示
            │
            ▼
    RAG 服务 (ragService.ts)
            │
            ├──→ retrieveContext()  # 上下文组装
            │       │
            │       ├── search('knowledge')  # 检索知识点
            │       ├── search('textbook')   # 检索教材
            │       └── search('questions')  # 检索题目
            │
            └──→ search()  # 单次检索
                    │
                    ▼
            后端 RAG 服务
                    │
                    ├──→ embed_texts()  # 查询转向量
                    └──→ search()       # 向量相似度检索
                            │
                            ▼
                    返回相关文档
                            │
                            ▼
                    组装增强 prompt
                            │
                            ▼
                    调用 LLM 生成回答
```

---

## 四、核心函数说明

### 4.1 后端服务 (`backend_rag/`)

#### `embedding_service.py`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `embed_texts(texts)` | 将文本列表转为向量 | `texts: list[str]` | `list[list[float]]` |
| `embed_single(text)` | 将单个文本转为向量 | `text: str` | `list[float]` |
| `_call_api(batch)` | 调用智谱 AI API | `batch: list[str]` | `list[list[float]]` |
| `_truncate_text(text)` | 截断超长文本 | `text: str` | `str` |
| `_get_from_cache(key)` | 从缓存获取向量 | `key: str` | `list[float] \| None` |
| `_save_to_cache(key, value)` | 保存向量到缓存 | `key: str, value: list[float]` | `void` |

**工作原理**：
1. 输入文本列表
2. 检查本地缓存，命中则直接返回
3. 未命中则批量调用智谱 AI API（每批最多 100 条）
4. 缓存结果并返回

#### `chroma_service.py`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `create_collection(name)` | 创建集合 | `name: str` | `Collection` |
| `add_documents(name, docs)` | 添加文档到集合 | `name: str, docs: list[dict]` | `bool` |
| `search(name, query, top_k, filter)` | 相似度检索 | `name: str, query: list[float], top_k: int, filter: dict` | `list[dict]` |
| `delete_collection(name)` | 删除集合 | `name: str` | `bool` |
| `list_collections()` | 列出所有集合 | 无 | `list[str]` |
| `get_collection(name)` | 获取集合 | `name: str` | `Collection` |

**工作原理**：
1. ChromaDB 持久化存储在本地目录
2. 每个集合对应一种数据类型（textbook/questions/knowledge）
3. 检索时计算查询向量与所有文档向量的余弦相似度
4. 返回相似度最高的 top_k 个结果

#### `main.py`

| 端点 | 方法 | 作用 | 请求体 | 响应 |
|------|------|------|--------|------|
| `/embeddings` | POST | 生成 embedding | `{"texts": [...]}` | `{"embeddings": [...]}` |
| `/collections/{name}/documents` | POST | 添加文档 | `{"documents": [...]}` | `{"success": true}` |
| `/collections/{name}/search` | POST | 相似度检索 | `{"query": "...", "top_k": 5}` | `{"results": [...]}` |
| `/collections` | GET | 列出集合 | 无 | `{"collections": [...]}` |
| `/collections/{name}` | DELETE | 删除集合 | 无 | `{"success": true}` |
| `/health` | GET | 健康检查 | 无 | `{"status": "ok"}` |

---

### 4.2 前端 RAG 服务 (`src/services/rag/`)

#### `types.ts` - 类型定义

```typescript
// 文档类型
interface RAGDocument {
  id: string;
  text: string;
  metadata: RAGDocumentMetadata;
}

// 检索结果
interface RAGSearchResult {
  id: string;
  score: number;      // 相似度分数 (0-1)
  text: string;
  metadata: RAGDocumentMetadata;
}

// 检索选项
interface RAGSearchOptions {
  collection?: string;  // 指定集合
  topK?: number;        // 返回数量
  filter?: Record<string, unknown>;  // 过滤条件
  useCache?: boolean;   // 是否使用缓存
}

// RAG 上下文
interface RAGContext {
  knowledge: string[];  // 知识点列表
  textbook: string[];   // 教材内容列表
  questions: string[];  // 相关题目列表
  combined: string;     // 合并后的文本
}
```

#### `ragService.ts` - 主服务

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `search(query, options)` | 单次检索 | `query: string, options?: RAGSearchOptions` | `Promise<RAGSearchResult[]>` |
| `batchSearch(queries, options)` | 批量检索 | `queries: string[], options?: RAGSearchOptions` | `Promise<RAGSearchResult[][]>` |
| `addDocuments(collection, docs)` | 添加文档 | `collection: string, docs: RAGDocument[]` | `Promise<boolean>` |
| `retrieveContext(query, subject)` | 上下文组装 | `query: string, subject?: string` | `Promise<RAGContext>` |
| `_fetchWithRetry(url, options, retries)` | 带重试的请求 | `url: string, options: RequestInit, retries: number` | `Promise<Response>` |

**`retrieveContext()` 工作流程**：
1. 并行调用三次 `search()`，分别检索 knowledge、textbook、questions
2. 将结果合并为 `RAGContext`
3. `combined` 字段包含所有检索到的文本，用于传递给 LLM

#### `ragCache.ts` - 缓存服务

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `get(key)` | 获取缓存 | `key: string` | `Promise<T \| null>` |
| `set(key, value, options)` | 设置缓存 | `key: string, value: T, options?: {ttl: number}` | `Promise<void>` |
| `delete(key)` | 删除缓存 | `key: string` | `Promise<void>` |
| `clear()` | 清空所有缓存 | 无 | `Promise<void>` |
| `clearExpired()` | 清理过期缓存 | 无 | `Promise<number>` |
| `getStats()` | 获取缓存统计 | 无 | `Promise<{total, expired, size}>` |

**缓存策略**：
- TTL 过期：默认 5 分钟
- LRU 淘汰：最多 100 条
- 存储：IndexedDB (独立数据库 `DayTrackRAGCache`)

#### `index.ts` - 导出入口

| 导出 | 类型 | 说明 |
|------|------|------|
| `search` | 函数 | 单次检索 |
| `batchSearch` | 函数 | 批量检索 |
| `addDocuments` | 函数 | 添加文档 |
| `retrieveContext` | 函数 | 上下文组装 |
| `useRAGSearch` | Hook | 检索 Hook |
| `useRAGContext` | Hook | 上下文组装 Hook |
| `useRAGCache` | Hook | 缓存管理 Hook |

---

### 4.3 AI 增强服务 (`src/services/`)

#### `aiWithRAG.ts`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `generateQuestionsWithRAG(topic, settings, subject, count)` | RAG 增强出题 | `topic: string, settings: AppSettings, subject?: string, count?: number` | `Promise<PracticeQuestion[]>` |
| `generateHintsWithRAG(question, settings, hintLevel)` | RAG 增强提示 | `question: PracticeQuestion, settings: AppSettings, hintLevel?: number` | `Promise<string>` |
| `answerKnowledgeQuestion(userQuery, settings, subject)` | 知识问答 | `userQuery: string, settings: AppSettings, subject?: string` | `Promise<{answer, sources}>` |

**`answerKnowledgeQuestion()` 工作流程**：
1. 调用 `retrieveContext()` 检索相关教材内容
2. 构建增强 prompt，包含检索到的上下文
3. 调用 LLM 生成回答
4. 返回回答和引用来源

#### `aiExplanationWithRAG.ts`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `generateEnhancedExplanation(question, settings, options)` | RAG 增强解析 | `question: PracticeQuestion, settings: AppSettings, options?: EnhancedExplanationOptions` | `Promise<AiExplanation>` |
| `getOrGenerateEnhancedExplanation(question, settings, options)` | 获取或生成解析（带缓存） | 同上 | `Promise<AiExplanation>` |
| `buildEnhancedPrompt(question, ragContext)` | 构建增强 prompt | `question: PracticeQuestion, ragContext: RAGContext \| null` | `string` |

**`generateEnhancedExplanation()` 工作流程**：
1. 调用 `retrieveContext()` 检索相关知识点
2. 如果 RAG 失败，降级为普通解析
3. 构建增强 prompt
4. 调用 LLM 生成解析
5. 缓存结果

---

### 4.4 数据预处理脚本 (`data_pipeline/rag_embed/`)

#### `chunker.py`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `chunk_textbook(text, metadata)` | 教材分块 | `text: str, metadata: dict` | `list[dict]` |
| `chunk_questions(questions)` | 题目提取 | `questions: list[dict]` | `list[dict]` |
| `chunk_knowledge_tags(tags)` | 知识点整理 | `tags: dict` | `list[dict]` |
| `_split_by_chapter(text)` | 按章节拆分 | `text: str` | `list[str]` |
| `_create_chunks(text, metadata, chunk_size, overlap)` | 创建分块 | `text: str, metadata: dict, chunk_size: int, overlap: int` | `list[dict]` |
| `_truncate_text(text, max_length)` | 截断超长文本 | `text: str, max_length: int` | `str` |
| `_filter_duplicates(chunks)` | 过滤重复分块 | `chunks: list[dict]` | `list[dict]` |

**分块规则**：
- 每块 500-1000 字符
- 重叠 100 字符（避免断裂）
- 保留元数据（科目、章节）
- 处理 LaTeX 公式（保留原样）

#### `uploader.py`

| 函数 | 作用 | 参数 | 返回值 |
|------|------|------|--------|
| `upload_documents(collection, docs)` | 上传文档 | `collection: str, docs: list[dict]` | `bool` |
| `batch_upload(collection, docs, batch_size)` | 批量上传 | `collection: str, docs: list[dict], batch_size: int` | `bool` |
| `test_connection()` | 测试连接 | 无 | `bool` |
| `_load_checkpoint()` | 加载断点 | 无 | `int` |
| `_save_checkpoint(index)` | 保存断点 | `index: int` | `void` |

**工作流程**：
1. 加载上次上传位置（断点续传）
2. 分批上传文档（默认每批 100 条）
3. 显示进度条
4. 保存当前位置

#### `main.py`

| 参数 | 作用 | 默认值 |
|------|------|--------|
| `--input-dir` | 输入目录 | `src/data/questions/` |
| `--server-url` | RAG 服务地址 | `http://localhost:8000` |
| `--collection` | 指定集合 | 全部 |
| `--batch-size` | 批量大小 | `100` |
| `--dry-run` | 试运行 | `false` |

---

### 4.5 UI 组件 (`src/components/rag/`)

#### `RelatedKnowledgePanel.tsx`

| 属性 | 类型 | 作用 |
|------|------|------|
| `knowledge` | `RelatedKnowledge[]` | 知识点列表 |
| `loading` | `boolean` | 加载状态 |
| `error` | `string \| null` | 错误信息 |
| `onKnowledgeClick` | `(id: string) => void` | 点击回调 |
| `className` | `string` | 自定义样式 |

**功能**：
- 显示相关知识点列表
- 支持展开/收起（超过 3 条时）
- 显示科目和章节标签
- 支持点击事件

#### `KnowledgeQAPanel.tsx`

| 属性 | 类型 | 作用 |
|------|------|------|
| `subject` | `string` | 当前科目 |
| `onAsk` | `(question: string) => Promise<{answer, sources}>` | 提问回调 |
| `className` | `string` | 自定义样式 |

**功能**：
- 输入框 + 发送按钮
- 显示 AI 回答
- 显示参考来源
- 支持回车提交

---

### 4.6 页面 (`src/pages/`)

#### `KnowledgeQAPage.tsx`

**功能**：
- 科目筛选（全部/数据结构/组成原理/网络/操作系统）
- 问题输入
- 热门问题推荐
- 历史记录展示
- AI 回答 + 参考来源

**工作流程**：
1. 用户选择科目（可选）
2. 用户输入问题
3. 调用 `answerKnowledgeQuestion()`
4. 显示回答和参考来源
5. 保存到历史记录

---

## 五、向量检索原理

### 5.1 Embedding 原理

```
文本 → 智谱 AI API → 1024 维向量

示例：
"二叉树遍历" → [0.12, -0.34, 0.56, ..., 0.78]
"树的遍历方法" → [0.11, -0.33, 0.55, ..., 0.77]  # 语义相似，向量接近
"快速排序" → [0.89, 0.12, -0.45, ..., 0.23]      # 语义不同，向量远离
```

### 5.2 相似度计算

```
余弦相似度 = cos(θ) = (A·B) / (|A|·|B|)

- similarity = 1：完全相同
- similarity = 0：无关
- similarity = -1：完全相反
```

### 5.3 检索流程

```
用户查询："什么是二叉树遍历？"
    │
    ▼
Embedding："二叉树遍历" → [0.12, -0.34, ...]
    │
    ▼
向量相似度检索
    │
    ├── 计算与所有文档向量的余弦相似度
    ├── 按相似度排序
    └── 返回 top_k 个结果
    │
    ▼
返回结果：
[
  { text: "二叉树遍历是指...", score: 0.95 },
  { text: "先序遍历的顺序是...", score: 0.89 },
  { text: "中序遍历可以用来...", score: 0.85 }
]
```

---

## 六、缓存机制

### 6.1 缓存策略

| 策略 | 配置 | 说明 |
|------|------|------|
| TTL 过期 | 5 分钟 | 超过时间自动失效 |
| LRU 淘汰 | 最多 100 条 | 超出时删除最旧的 |
| 存储位置 | IndexedDB | 独立数据库 `DayTrackRAGCache` |

### 6.2 缓存键生成

```typescript
// 缓存键 = 集合名 + 查询文本 + 过滤条件的哈希
const cacheKey = `${collection}:${hash(query + JSON.stringify(filter))}`;
```

---

## 七、降级策略

```
RAG 服务不可用时的降级流程：

1. 前端 ragService.search() 抛出异常
2. aiWithRAG 捕获异常，设置 ragContext = null
3. 构建不包含 RAG 上下文的普通 prompt
4. 调用 LLM 生成普通回答（无教材引用）

用户体验：功能降级但不中断
```

**代码示例**：
```typescript
let ragContext = null;
try {
  ragContext = await retrieveContext(question.question, question.subject);
} catch (error) {
  // RAG 失败时降级为普通解析
  console.warn('RAG 检索失败，降级为普通解析:', error);
}
```

---

## 八、完整调用链路示例

```
用户输入："什么是二叉树的遍历？"
    │
    ▼
KnowledgeQAPage.handleAsk()
    │
    ▼
aiWithRAG.answerKnowledgeQuestion()
    │
    ├──→ ragService.retrieveContext()
    │        │
    │        ├──→ ragService.search("二叉树遍历", {collection: 'knowledge'})
    │        │        │
    │        │        └──→ 后端 /api/rag/collections/knowledge/search
    │        │                 │
    │        │                 ├──→ embedding_service → 智谱 AI → 向量
    │        │                 └──→ chroma_service → 相似度检索 → 结果
    │        │
    │        ├──→ ragService.search("二叉树遍历", {collection: 'textbook'})
    │        └──→ ragService.search("二叉树遍历", {collection: 'questions'})
    │
    └──→ callAI(增强 prompt)
             │
             └──→ LLM 生成回答
                      │
                      ▼
             返回：{ answer: "二叉树遍历是指...", sources: [...] }
```

---

## 九、启动命令

### 9.1 后端 RAG 服务

```bash
cd backend_rag
pip install -r requirements.txt
cp .env.example .env  # 填入 ZHIPU_API_KEY
python main.py
```

### 9.2 数据预处理

```bash
cd data_pipeline/rag_embed
pip install -r requirements.txt

# 试运行
python main.py --dry-run

# 实际上传
python main.py --server-url http://localhost:8000
```

### 9.3 前端开发

```bash
npm run dev
```

---

## 十、测试命令

### 10.1 后端测试

```bash
cd backend_rag
python -m pytest tests/ -v
```

### 10.2 前端测试

```bash
npm run test -- src/services/rag/__tests__/
npm run test -- src/components/rag/__tests__/
npm run test -- src/pages/__tests__/KnowledgeQAPage.test.tsx
```

### 10.3 预处理脚本测试

```bash
cd data_pipeline/rag_embed
python -m pytest tests/ -v
```

---

## 十一、环境变量配置

### 后端 `.env`

```bash
ZHIPU_API_KEY=your_api_key_here    # 智谱 AI API Key
CHROMA_PERSIST_DIR=./data          # ChromaDB 持久化目录
SERVER_PORT=8000                    # 服务端口
EMBEDDING_MODEL=embedding-2         # Embedding 模型
MAX_INPUT_LENGTH=1000               # 最大输入长度
RATE_LIMIT_PER_SECOND=10            # 每秒请求限制
```

### 前端 `.env`

```bash
VITE_RAG_API_URL=http://localhost:8000  # RAG 服务地址
```

---

## 十二、安全与限流

| 措施 | 配置 | 说明 |
|------|------|------|
| API 密钥 | `.env` 文件 | 禁止硬编码 |
| 输入截断 | 1000 字符 | 防止超长文本爆 token |
| 调用限流 | 10 次/秒 | 防止过度调用 |
| 请求超时 | 30 秒 | 防止长时间等待 |
| 重试机制 | 3 次 | 指数退避 |
| 降级策略 | 失败时降级 | 保证服务可用 |
