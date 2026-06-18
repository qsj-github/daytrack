# DayTrack RAG 系统设计文档

## 一、整体架构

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
│   ├── README.md                   # 使用说明
│   └── tests/                      # 测试目录
│       ├── test_embedding.py
│       └── test_chroma.py
│
├── src/
│   ├── services/
│   │   ├── rag/                    # 前端 RAG 服务层
│   │   │   ├── types.ts            # 类型定义
│   │   │   ├── ragCache.ts         # 缓存服务
│   │   │   ├── ragService.ts       # 主服务
│   │   │   ├── index.ts            # 导出入口
│   │   │   └── __tests__/
│   │   │       └── ragService.test.ts
│   │   ├── aiWithRAG.ts            # AI 出题/提示/问答增强
│   │   └── aiExplanationWithRAG.ts # AI 解析增强
│   │
│   ├── components/
│   │   └── rag/                    # RAG UI 组件
│   │       ├── RelatedKnowledgePanel.tsx
│   │       ├── KnowledgeQAPanel.tsx
│   │       ├── index.ts
│   │       └── __tests__/
│   │           └── RelatedKnowledgePanel.test.tsx
│   │
│   └── pages/
│       ├── KnowledgeQAPage.tsx     # 知识问答页面
│       └── __tests__/
│           └── KnowledgeQAPage.test.tsx
│
└── data_pipeline/
    └── rag_embed/                  # 数据预处理脚本
        ├── chunker.py              # 文本分块器
        ├── uploader.py             # 数据上传器
        ├── main.py                 # CLI 入口
        ├── requirements.txt
        ├── .env.example
        ├── README.md
        └── tests/
            ├── test_chunker.py
            └── test_uploader.py
```

## 三、数据预处理流程

### 3.1 数据源

| 数据类型 | 文件位置 | 格式 |
|----------|----------|------|
| 教材全文 | `src/data/questions/2026王道*/*.pdf-*/full.md` | Markdown |
| 题目数据 | `src/data/questions/2026王道*_exam.json` | JSON |
| 知识点标签 | `src/data/questions/*_knowledge_tags.json` | JSON |

### 3.2 分块策略 (chunker.py)

```python
# 教材分块：按章节拆分
- 每块大小：500-1000 字符
- 重叠区域：100 字符（避免语义断裂）
- 保留元数据：科目、章节、页码
- 特殊处理：LaTeX 公式保留原样，图片引用保留路径

# 题目提取：将 JSON 结构转为文本
- 格式："题目：{question}\n选项：{options}\n答案：{answer}"

# 知识点整理：将标签转为文档
- 格式："{label}：{keywords}"
```

### 3.3 上传流程 (uploader.py)

```python
1. 扫描输入目录，收集所有待处理文件
2. 调用 chunker 进行文本分块
3. 批量调用后端 API 生成 Embedding
4. 存入 ChromaDB 对应的 Collection
5. 支持断点续传（记录已上传位置）
```

### 3.4 运行命令

```bash
# 试运行（不实际上传）
cd data_pipeline/rag_embed
python main.py --dry-run

# 实际上传
python main.py --server-url http://localhost:8000

# 指定 collection
python main.py --collection textbook --batch-size 50
```

## 四、Embedding 原理

### 4.1 什么是 Embedding

Embedding 是将文本转换为高维向量的过程，向量表示文本的语义信息。

```
"二叉树遍历" → [0.12, -0.34, 0.56, ..., 0.78]  # 1024 个数字
"树的遍历方法" → [0.11, -0.33, 0.55, ..., 0.77]  # 语义相似，向量接近
"快速排序" → [0.89, 0.12, -0.45, ..., 0.23]      # 语义不同，向量远离
```

### 4.2 Embedding 服务 (embedding_service.py)

```python
class EmbeddingService:
    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """
        将文本列表转为向量列表
        
        特性：
        1. 批量处理：每批最多 100 条
        2. 本地缓存：避免重复调用 API
        3. 限流控制：每秒最多 10 次请求
        4. 输入截断：单条最多 1000 字符
        5. 重试机制：失败时重试 3 次（指数退避）
        """
        results = []
        for batch in chunks(texts, 100):
            # 检查缓存
            cached = self.get_from_cache(batch)
            if cached:
                results.extend(cached)
                continue
            
            # 调用智谱 AI API
            response = self.client.embeddings.create(
                model="embedding-2",
                input=batch
            )
            
            # 缓存结果
            self.save_to_cache(batch, response.data)
            results.extend(response.data)
        
        return results
```

### 4.3 配置项

```env
ZHIPU_API_KEY=your_api_key_here    # 智谱 AI API Key
EMBEDDING_MODEL=embedding-2        # 模型名称
MAX_INPUT_LENGTH=1000              # 最大输入长度
RATE_LIMIT_PER_SECOND=10           # 每秒请求数限制
```

## 五、向量数据库 (ChromaDB)

### 5.1 什么是向量数据库

向量数据库专门用于存储和检索高维向量，支持相似度搜索。

### 5.2 ChromaDB 服务 (chroma_service.py)

```python
class ChromaService:
    def __init__(self):
        # 持久化存储到本地目录
        self.client = chromadb.PersistentClient(
            path="./data"
        )
    
    def search(self, collection_name, query_vector, top_k=5, filter=None):
        """
        相似度检索
        
        原理：
        1. 计算查询向量与所有文档向量的余弦相似度
        2. 返回相似度最高的 top_k 个结果
        3. 支持元数据过滤（如只搜索特定科目）
        """
        collection = self.client.get_collection(collection_name)
        results = collection.query(
            query_embeddings=[query_vector],
            n_results=top_k,
            where=filter  # 例如 {'subject': '数据结构'}
        )
        return results
```

### 5.3 Collection 设计

| Collection | 用途 | 数据来源 |
|------------|------|----------|
| `textbook` | 教材内容 | full.md 分块 |
| `questions` | 题目数据 | exam.json 提取 |
| `knowledge` | 知识点标签 | knowledge_tags.json |

### 5.4 余弦相似度

```
similarity = cos(θ) = (A·B) / (|A|·|B|)

- similarity = 1：完全相同
- similarity = 0：无关
- similarity = -1：完全相反
```

## 六、前端 RAG 服务

### 6.1 类型定义 (types.ts)

```typescript
// RAG 文档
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

// RAG 上下文（用于传递给 LLM）
interface RAGContext {
  knowledge: string[];  // 知识点列表
  textbook: string[];   // 教材内容列表
  questions: string[];  // 相关题目列表
  combined: string;     // 合并后的文本
}
```

### 6.2 检索服务 (ragService.ts)

```typescript
class RAGService {
  async search(query: string, options?: RAGSearchOptions): Promise<RAGSearchResult[]> {
    // 1. 检查缓存
    const cacheKey = this.getCacheKey(query, options);
    const cached = await ragCache.get(cacheKey);
    if (cached) return cached;
    
    // 2. 调用后端 API
    const response = await fetch(`${this.baseUrl}/collections/${collection}/search`, {
      method: 'POST',
      body: JSON.stringify({ query, top_k: options.topK, filter: options.filter })
    });
    
    // 3. 缓存结果（5 分钟过期）
    await ragCache.set(cacheKey, results, { ttl: 300000 });
    
    return results;
  }
  
  async retrieveContext(query: string, subject?: string): Promise<RAGContext> {
    // 并行检索三类内容
    const [knowledge, textbook, questions] = await Promise.all([
      this.search(query, { collection: 'knowledge', topK: 3 }),
      this.search(query, { collection: 'textbook', topK: 3 }),
      this.search(query, { collection: 'questions', topK: 2 })
    ]);
    
    // 组装为 LLM 上下文
    return {
      knowledge: knowledge.map(r => r.text),
      textbook: textbook.map(r => r.text),
      questions: questions.map(r => r.text),
      combined: [...knowledge, ...textbook].map(r => r.text).join('\n')
    };
  }
}
```

### 6.3 缓存服务 (ragCache.ts)

```typescript
class RAGCache {
  // 基于 IndexedDB 的持久化缓存
  private db = new Dexie('DayTrackRAGCache');
  
  async set(key: string, value: any, options = { ttl: 300000 }) {
    await this.db.cache.put({
      key,
      value,
      timestamp: Date.now(),
      expiresAt: Date.now() + options.ttl  // 5 分钟过期
    });
    
    // LRU 淘汰：最多 100 条
    await this.evict();
  }
  
  async get(key: string) {
    const entry = await this.db.cache.get(key);
    if (!entry) return null;
    
    // 检查是否过期
    if (Date.now() > entry.expiresAt) {
      await this.db.cache.delete(key);
      return null;
    }
    
    return entry.value;
  }
}
```

### 6.4 React Hooks

```typescript
// 检索 Hook
function useRAGSearch(query: string, options?: RAGSearchOptions) {
  const [results, setResults] = useState<RAGSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const search = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ragService.search(query, options);
      setResults(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query, options]);
  
  return { results, loading, error, search };
}

// 上下文组装 Hook
function useRAGContext(query: string, subject?: string) {
  const [context, setContext] = useState<RAGContext | null>(null);
  const [loading, setLoading] = useState(false);
  
  const retrieve = useCallback(async () => {
    setLoading(true);
    const data = await ragService.retrieveContext(query, subject);
    setContext(data);
    setLoading(false);
  }, [query, subject]);
  
  return { context, loading, retrieve };
}
```

## 七、AI 增强服务

### 7.1 知识问答 (aiWithRAG.ts)

```typescript
async function answerKnowledgeQuestion(
  userQuery: string,
  settings: AppSettings,
  subject?: string
): Promise<{ answer: string; sources: string[] }> {
  // 1. RAG 检索相关教材内容
  let context = '';
  let sources: string[] = [];
  
  try {
    const ragContext = await retrieveContext(userQuery, subject);
    context = ragContext.combined;
    sources = ragContext.textbook.slice(0, 3);
  } catch (error) {
    // RAG 失败时降级为普通回答
    console.warn('RAG 检索失败:', error);
  }
  
  // 2. 构建增强 prompt
  const prompt = `
你是一个计算机考研辅导老师。
用户问题：${userQuery}

${context ? `相关教材内容：\n${context}` : '无特定教材内容'}

请用简洁明了的语言回答，并标注引用来源。
`;
  
  // 3. 调用 LLM 生成回答
  const answer = await callAI(settings, prompt);
  
  return { answer, sources };
}
```

### 7.2 题目解析增强 (aiExplanationWithRAG.ts)

```typescript
async function generateEnhancedExplanation(
  question: PracticeQuestion,
  settings: AppSettings
): Promise<AiExplanation> {
  // 1. 检索相关知识点
  let ragContext = null;
  try {
    ragContext = await retrieveContext(question.question, question.subject);
  } catch (error) {
    // RAG 失败时降级为普通解析
    console.warn('RAG 检索失败，降级为普通解析:', error);
  }
  
  // 2. 构建增强 prompt
  const prompt = `
请解析这道题。

题目：${question.question}
选项：${question.options?.join(' | ')}
正确答案：${question.answer}

${ragContext ? `相关知识点：\n${ragContext.combined}` : ''}

请说明：
1. 考察了什么知识点
2. 为什么正确答案是对的
${ragContext ? '3. 引用相关知识点说明' : ''}
`;
  
  // 3. 调用 LLM
  const response = await callAI(settings, prompt);
  
  return {
    id: question.id,
    questionId: question.id,
    explanation: response,
    knowledgePoint: ragContext?.knowledge?.[0] || '',
    createdAt: Date.now(),
  };
}
```

### 7.3 AI 出题增强

```typescript
async function generateQuestionsWithRAG(
  topic: string,
  settings: AppSettings,
  subject?: string,
  count: number = 5
): Promise<PracticeQuestion[]> {
  // 1. 检索相关教材内容
  let context = '';
  try {
    const ragContext = await retrieveContext(topic, subject);
    context = ragContext.combined;
  } catch (error) {
    console.warn('RAG 检索失败:', error);
  }
  
  // 2. 构建 prompt（包含教材内容）
  const prompt = `
基于以下教材内容，生成 ${count} 道考研练习题（主题：${topic}）：

${context || '无特定教材内容，请根据考研大纲生成'}

要求：题型为单选题，难度适中，贴近考研真题风格。
`;
  
  // 3. 调用 LLM 生成题目
  const response = await callAI(settings, prompt);
  return parseQuestions(response);
}
```

## 八、UI 组件

### 8.1 RelatedKnowledgePanel

展示 RAG 检索的相关知识点。

```tsx
<RelatedKnowledgePanel
  knowledge={searchResults}      // 检索结果
  loading={isLoading}            // 加载状态
  error={error}                  // 错误信息
  onKnowledgeClick={(id) => {}}  // 点击事件
/>
```

**特性**：
- 默认显示前 3 条，可展开查看全部
- 显示知识点来源（科目、章节）
- 支持点击跳转

### 8.2 KnowledgeQAPanel

内嵌的知识问答面板。

```tsx
<KnowledgeQAPanel
  subject="数据结构"                    // 可选：限定科目
  onAsk={answerKnowledgeQuestion}       // 问答函数
/>
```

### 8.3 KnowledgeQAPage

完整的知识问答页面。

**功能**：
- 科目筛选（数据结构/组成原理/网络/操作系统）
- 热门问题推荐
- 历史问答记录
- 来源引用展示

## 九、完整调用链路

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
        │        │                 └──→ embedding_service → 智谱 AI → 向量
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

## 十、降级策略

当 RAG 服务不可用时，系统自动降级：

```
1. ragService.search() 抛出异常
2. aiWithRAG 捕获异常，设置 ragContext = null
3. 构建不包含 RAG 上下文的普通 prompt
4. 调用 LLM 生成普通回答（无教材引用）

用户体验：功能降级但不中断
```

## 十一、启动命令

### 后端 RAG 服务

```bash
cd backend_rag
pip install -r requirements.txt
cp .env.example .env  # 填入 ZHIPU_API_KEY
python main.py        # 启动服务 (默认端口 8000)
```

### 数据预处理

```bash
cd data_pipeline/rag_embed
pip install -r requirements.txt

# 试运行
python main.py --dry-run

# 实际上传
python main.py --server-url http://localhost:8000

# 指定 collection
python main.py --collection textbook --batch-size 50
```

### 前端开发

```bash
npm run dev  # 启动开发服务器
npm run test -- src/services/rag/  # 运行 RAG 测试
```

## 十二、环境变量配置

### 后端 (.env)

```env
ZHIPU_API_KEY=your_api_key_here
CHROMA_PERSIST_DIR=./data
SERVER_PORT=8000
EMBEDDING_MODEL=embedding-2
MAX_INPUT_LENGTH=1000
RATE_LIMIT_PER_SECOND=10
```

### 前端 (.env)

```env
VITE_RAG_API_URL=http://localhost:8000
```

## 十三、测试

### 后端测试

```bash
cd backend_rag
python -m pytest tests/ -v
```

### 前端测试

```bash
npm run test -- src/services/rag/
npm run test -- src/components/rag/
npm run test -- src/pages/__tests__/KnowledgeQAPage.test.tsx
```

### 预处理脚本测试

```bash
cd data_pipeline/rag_embed
python -m pytest tests/ -v
```

## 十四、核心价值

| 传统方式 | RAG 增强 |
|----------|----------|
| AI 只能基于训练数据回答 | AI 可以引用教材内容回答 |
| 回答可能不准确 | 回答有据可依 |
| 无法引用来源 | 可以标注参考来源 |
| 知识更新需要重新训练 | 更新教材即可更新知识库 |
