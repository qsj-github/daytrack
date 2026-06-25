# RAG 功能增强设计文档

## 概述

本设计涵盖三个子项目，分步实施，逐步完善 RAG 系统的生成层、检索质量和前端体验。

- **子项目 1**：后端 LLM 编排层 — 将 LLM 调用从前端移到后端，前端不持有 AI API Key
- **子项目 2**：检索质量提升 — Query Rewriting + Jina Reranking，零本地资源消耗
- **子项目 3**：前端功能补全 — AIChatPanel 接入 RAG + KnowledgeQA 历史持久化

## 部署约束

- 服务器：4核4G 内存，40G 硬盘，3M 带宽
- LLM：智谱 glm-4-flash（免费额度，云端 API）
- Reranking：Jina Reranker API（1000 次/天免费）
- 向量库：ChromaDB（本地持久化）
- 用量记录：SQLite（复用 daytrack.db，零额外内存）

---

## 子项目 1：后端 LLM 编排层

### 架构

将"RAG 检索 + Prompt 组装 + LLM 调用"从前端移到后端。前端只发一个请求，后端完成全流程后返回结果。

```
前端 → POST /api/rag/chat (主后端, JWT认证)
       ↓
    主后端 rag_proxy → RAG后端检索 → ChromaDB
       ↓
    RAG后端 llm_service → 智谱 glm-4-flash → 返回结果
       ↓
    前端直接展示
```

### 新增组件

| 组件 | 位置 | 职责 |
|------|------|------|
| `llm_service.py` | `backend_rag/` | 调用智谱 LLM API，支持流式/非流式 |
| `POST /api/rag/chat` | `backend_rag/main.py` | 统一 LLM 编排端点：检索 + Prompt 组装 + LLM 生成 |
| `POST /api/rag/explain` | `backend_rag/main.py` | 题目解析端点 |
| `POST /api/rag/questions` | `backend_rag/main.py` | AI 出题端点 |
| 代理路由更新 | `backend_main/routers/rag_proxy.py` | 代理新端点到主后端 |

### API 端点设计

#### POST /api/rag/chat — 知识问答

```json
// 请求
{
    "query": "二叉树的遍历方式有哪些？",
    "subject": "数据结构",
    "history": [
        {"role": "user", "content": "二叉树有哪些遍历方式？"},
        {"role": "assistant", "content": "二叉树主要有四种遍历方式..."}
    ],
    "stream": true
}

// 响应（非流式）
{
    "answer": "二叉树的遍历方式主要有四种...",
    "sources": [
        {"text": "...", "score": 0.85, "collection": "textbook", "metadata": {}}
    ]
}

// 响应（流式 SSE）
data: {"type": "token", "content": "二叉"}
data: {"type": "token", "content": "树的"}
data: {"type": "done", "sources": [...]}
```

#### POST /api/rag/explain — 题目解析

```json
// 请求
{
    "question": {
        "text": "下列关于二叉树的说法...",
        "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
        "answer": "C",
        "explanation": "..."
    },
    "subject": "数据结构",
    "stream": true
}

// 响应结构同 chat，answer 为 AI 增强解析
```

#### POST /api/rag/questions — AI 出题

```json
// 请求
{
    "topic": "二叉树遍历",
    "subject": "数据结构",
    "count": 3,
    "stream": true
}

// 响应
{
    "questions": [
        {
            "text": "下列关于二叉树前序遍历的说法...",
            "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
            "answer": "B",
            "explanation": "...",
            "source": {"text": "...", "score": 0.9, "collection": "textbook"}
        }
    ]
}
```

### llm_service.py 核心接口

```python
class LLMService:
    async def chat(self, messages: list[dict], stream: bool = False) -> AsyncGenerator[str, None] | str:
        """调用智谱 LLM，支持流式/非流式"""

    async def rewrite_query(self, query: str, subject: str | None = None) -> str:
        """查询改写（子项目 2）"""

    async def rag_chat(self, query: str, context: str, history: list[dict], stream: bool = False) -> ...:
        """RAG 问答：组装 prompt → 调用 LLM"""

    async def rag_explain(self, question: dict, context: str, stream: bool = False) -> ...:
        """RAG 解析：组装 prompt → 调用 LLM"""

    async def rag_generate_questions(self, topic: str, context: str, count: int) -> ...:
        """RAG 出题：组装 prompt → 调用 LLM"""
```

### 认证与限流

| 端点 | 认证 | 限流 |
|------|------|------|
| `/api/rag/chat` | JWT (主后端) + API Key (RAG后端) | 20次/分钟 |
| `/api/rag/explain` | 同上 | 15次/分钟 |
| `/api/rag/questions` | 同上 | 10次/分钟 |

### 降级策略（三层）

| 层级 | 触发条件 | 降级行为 | 用户体验 |
|------|---------|---------|---------|
| L1 | LLM API 调用失败/超时 | 返回 RAG 检索结果（无 AI 解读） | 显示"AI 暂不可用，以下是相关知识点"，展示 sources |
| L2 | RAG 检索无结果 | 用空 context 调 LLM（纯知识问答） | 正常回答，标注"无教材参考" |
| L3 | 后端服务不可用 | 前端展示错误提示 | "服务暂时不可用，请稍后重试" |

### 前端改动

| 文件 | 改动 |
|------|------|
| `src/services/ai.ts` | `callAI` 改为调主后端 `/api/rag/chat` 等；移除 `aiApiKey`、`corsProxyUrl` 相关逻辑 |
| `src/services/aiWithRAG.ts` | 删除前端 prompt 拼接逻辑，改为调后端端点 |
| `src/services/aiExplanationWithRAG.ts` | 同上 |
| `src/store/useSettingsStore.ts` | 移除 `aiApiKey`、`aiProvider`、`corsProxyUrl` 设置项 |
| `src/pages/KnowledgeQAPage.tsx` | 改用新 `/api/rag/chat` 端点，支持流式显示 |
| `src/components/PracticeCard.tsx` | 解析改用 `/api/rag/explain` |

### 移除 BYOK 模式

- 移除 `useSettingsStore` 中的 `aiApiKey`、`aiProvider`、`corsProxyUrl`、`aiModel`
- 移除 `ai.ts` 中的 BYOK 逻辑（直连 OpenAI/Anthropic）
- 已有用户存储的 `aiApiKey` 在升级后自动忽略（不删除，只是不再使用）

---

## 子项目 2：检索质量提升

### Query Rewriting（查询改写）

用智谱 glm-4-flash 将短查询扩展为更丰富的检索查询。

```python
async def rewrite_query(self, query: str, subject: str | None = None) -> str:
    prompt = f"""你是一个检索查询优化器。将用户的简短问题扩展为更详细的检索查询，
    保留原意但增加同义词和相关概念。
    {"学科背景：" + subject if subject else ""}

    用户查询：{query}

    只输出改写后的查询，不要解释。"""
    return await self.chat([{"role": "user", "content": prompt}])
```

示例：
- 输入："二叉树" → 输出："二叉树 遍历 前序中序后序 层序遍历 二叉搜索树 结构性质"
- 输入："进程调度" → 输出："进程调度算法 先来先服务 短作业优先 时间片轮转 优先级调度 进程状态转换"

### Reranking（重排序）

用 Jina Reranker API 对检索结果重排序。

```python
# 新增 reranker_service.py
class RerankerService:
    def __init__(self):
        self.api_key = os.getenv("JINA_API_KEY", "")
        self.api_url = "https://api.jina.ai/v1/rerank"

    async def rerank(self, query: str, documents: list[str], top_n: int = 5) -> list[dict]:
        resp = await httpx.AsyncClient().post(
            self.api_url,
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={
                "model": "jina-reranker-v2-base-multilingual",
                "query": query,
                "documents": documents,
                "top_n": top_n,
            }
        )
        results = resp.json()["results"]
        return sorted(results, key=lambda x: x["relevance_score"], reverse=True)
```

### 检索流程变化

```
【当前】
query → embed → ChromaDB.search(topK=5) → 返回

【改进后】
query → Query Rewriting(glm-4-flash) → rewritten_query
     → embed(rewritten_query) → ChromaDB.search(topK=20)
     → Jina Reranker(query, top20_docs, top_n=5)
     → 返回重排后的 top5
```

### 性能与成本

| 步骤 | 耗时 | 成本 |
|------|------|------|
| Query Rewriting | ~500ms | 智谱免费额度内 |
| 向量检索 topK=20 | ~50ms | 零 |
| Jina Reranking | ~300ms | 1000次/天免费 |
| 总计 | ~850ms | 零 |

### 降级策略

| 条件 | 降级行为 |
|------|---------|
| Jina API 不可用 | 跳过 Reranking，直接用 ChromaDB 原始排序 |
| Query Rewriting 失败 | 用原始查询检索 |
| Jina API Key 未配置 | 跳过 Reranking（本地开发场景） |

### 配置项

```python
# backend_rag/config.py 新增
ENABLE_QUERY_REWRITING: bool = os.getenv("ENABLE_QUERY_REWRITING", "true") == "true"
ENABLE_RERANKING: bool = os.getenv("ENABLE_RERANKING", "true") == "true"
JINA_API_KEY: str = os.getenv("JINA_API_KEY", "")
RERANK_TOP_K: int = int(os.getenv("RERANK_TOP_K", "20"))  # 检索多少条做重排
RERANK_TOP_N: int = int(os.getenv("RERANK_TOP_N", "5"))   # 重排后返回多少条
```

---

## 子项目 3：前端功能补全

### 3.1 AIChatPanel 接入 RAG

AIChatPanel 当前用途：针对某道具体题目的对话式深度解析辅导。系统指令为"针对这道题目为学生提供对话式辅导"。

改动：对话改为调后端 `/api/rag/explain`，自动带 RAG 上下文。

| 改动点 | 说明 |
|--------|------|
| 消息发送 | `callAIWithMessages` → `streamChat(query, subject, onToken, onDone)` |
| 流式显示 | 逐 token 渲染回答，体验更流畅 |
| 来源展示 | 回答下方展示 RAG sources（教材段落/知识点） |
| 科目感知 | 从当前页面的 subject 自动传入（如做题页是"数据结构"） |
| 上下文记忆 | 保留最近 3 轮对话历史，作为多轮对话 context 传给后端 |

场景区分：

| 场景 | 端点 | RAG 上下文 | 说明 |
|------|------|-----------|------|
| AIChatPanel（题目辅导） | `/api/rag/explain` | 题目相关知识点 | 深度解析题目，RAG 提供相关知识点辅助 |
| KnowledgeQAPage（知识点问答） | `/api/rag/chat` | 教材段落 + 知识点 | 通用知识问答，RAG 提供教材原文 |

### 3.2 KnowledgeQA 历史持久化

历史记录存 IndexedDB。

```typescript
// 新增 src/services/qaHistoryService.ts
const DB_NAME = 'daytrack';
const STORE_NAME = 'qaHistory';

export const qaHistoryService = {
    async add(record: QARecord): Promise<void>,
    async getAll(subject?: string): Promise<QARecord[]>,
    async delete(id: string): Promise<void>,
    async clear(): Promise<void>,
};

interface QARecord {
    id: string;
    query: string;
    answer: string;
    sources: Source[];
    subject?: string;
    createdAt: number;
}
```

UI 改动：

| 改动点 | 说明 |
|--------|------|
| 页面加载 | 从 IndexedDB 读取历史，恢复展示 |
| 新问答 | 写入 IndexedDB + 更新 state |
| 清空按钮 | 调 `qaHistoryService.clear()` |
| 科目筛选 | 按 subject 过滤历史记录 |

### 3.3 浏览器端缓存策略（服务器负载优化）

| 缓存层 | 存储位置 | 内容 | TTL | 减少的请求 |
|--------|---------|------|-----|----------|
| RAG 检索缓存 | IndexedDB (已有 `ragCache`) | 检索结果 (query→docs) | 5 分钟 | 重复查询不调后端 |
| LLM 回答缓存 | IndexedDB (新增 `aiResponses`) | 问答/解析结果 | 30 分钟 | 相同问题不重复调 LLM |
| 教材知识点缓存 | IndexedDB (新增 `knowledgeBase`) | 按 nodeId 缓存教材段落 | 24 小时 | 知识点浏览不调后端 |
| 题目解析缓存 | IndexedDB (已有 `aiExplanations`) | AI 解析结果 | 永久 | 做过的题不再重复解析 |

安全措施：
- 缓存数据不含 API Key，仅含检索结果和 AI 回答
- IndexedDB 数据仅同源可访问（浏览器同源策略）
- LLM 回答缓存用 query + subject 的哈希做 key，不存原始查询（隐私）

### 3.4 前端改动汇总

| 文件 | 改动 |
|------|------|
| `src/components/ai/AIChatPanel.tsx` | 接入 `/api/rag/explain`，流式显示，展示 sources |
| `src/pages/KnowledgeQAPage.tsx` | 历史持久化到 IndexedDB |
| `src/services/rag/streamService.ts` | 新增，SSE 流式读取 |
| `src/services/qaHistoryService.ts` | 新增，QA 历史 IndexedDB 操作 |
| `src/services/ai.ts` | `callAI` 改为调后端，移除 BYOK |
| `src/services/aiWithRAG.ts` | 简化为调后端端点 |
| `src/services/aiExplanationWithRAG.ts` | 简化为调后端端点 |
| `src/store/useSettingsStore.ts` | 移除 `aiApiKey`/`aiProvider`/`corsProxyUrl` |

---

## LLM 调用限制策略

### 三层防护

| 层级 | 机制 | 限制 | 说明 |
|------|------|------|------|
| L1 速率限制 | 每用户每分钟 | 免费 5 次/分钟，付费 20 次/分钟 | 防短时间轰炸 |
| L2 每日额度 | 每用户每天 | 免费 30 次/天，付费 200 次/天 | 防长期滥用 |
| L3 缓存命中 | 相同问题 | 不计入额度 | 鼓励复用，省成本 |

### 实现：SQLite（复用 daytrack.db）

```python
# models.py 新增
class LLMUsage(Base):
    __tablename__ = "llm_usage"
    id = Column(Integer, primary_key=True)
    user_id = Column(String, ForeignKey("users.id"))
    endpoint = Column(String)  # chat / explain / questions
    created_at = Column(DateTime, default=datetime.utcnow)

# 查询：SELECT COUNT(*) FROM llm_usage WHERE user_id=? AND created_at >= today
```

选择 SQLite 而非 Redis：4G 服务器内存紧张，SQLite 零额外内存占用。

### 额度消耗规则

| 操作 | 消耗 | 说明 |
|------|------|------|
| `/api/rag/chat` | 1 次 | 每次问答消耗 1 次 |
| `/api/rag/explain` | 1 次 | 每次解析消耗 1 次 |
| `/api/rag/questions` | 2 次 | 出题消耗 2 次（成本更高） |
| 缓存命中 | 0 次 | 相同 query+subject 不消耗 |
| RAG 检索失败（L2 降级） | 0 次 | 未调 LLM 不消耗 |

### 超额响应

```json
// 429 响应
{
    "error": "今日 AI 调用次数已用尽",
    "detail": {
        "used": 30,
        "limit": 30,
        "reset_at": "2026-06-25T00:00:00+08:00",
        "upgrade_hint": "升级到 PRO 获取 200 次/天额度"
    }
}
```

前端在收到 429 时展示友好的额度提示，而非报错。

---

## 实施顺序

1. **子项目 1**：后端 LLM 编排层（基础设施，后续子项目依赖它）
2. **子项目 2**：检索质量提升（在 LLM 编排层上叠加 Reranking + Query Rewriting）
3. **子项目 3**：前端功能补全（用户体验层）

每个子项目独立可交付，有独立的 spec → plan → implementation 周期。
