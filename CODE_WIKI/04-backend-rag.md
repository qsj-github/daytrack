# 04 · 后端 RAG（FastAPI + ChromaDB + GLM）

> 目录：`backend_rag/`，服务端口 **8000**，**仅内网**访问，前端永不直连。所有端点经 `Depends(verify_api_key)` 鉴权。

## 1. 服务装配（`main.py`）

`lifespan` 启动时初始化四个单例服务：

```python
embedding_service = EmbeddingService()
chroma_service = ChromaService()
llm_service = LLMService()
reranker_service = RerankerService()
```

- **密钥鉴权** `verify_api_key`：用 `hmac.compare_digest`（bytes 比较）校验 Bearer token 是否等于 `RAG_API_KEY`；未配置返回 503，非法返回 401。
- CORS：生产默认全拒；开发放行 localhost。生产禁用 Swagger。
- `_retrieve_context()`：查询改写 → 向量检索 → 重排序，带降级链路。

## 2. 服务类

### `embedding_service.py` · EmbeddingService
- 校验 `ZHIPU_API_KEY`，创建 ZhipuAI 客户端。
- `embed_texts(texts)`：调 `embedding-2`，带限流、重试、输入长度(1000)校验、批量嵌入。

### `chroma_service.py` · ChromaService（核心向量库）
- `chromadb.PersistentClient(path=CHROMA_PERSIST_DIR)` 嵌入式持久化（无独立 server 进程，节省 4G 内存）。
- collection：**`knowledge`**（知识点）、**`textbook`**（教材）、**`questions`**（历年真题）。
- 关键方法：
  - `create_collection(name)` / `add_documents(name, docs)`（upsert）
  - `search(collection, query_embedding, top_k, filter)` / `search_all(...)`
  - `get_by_metadata(where=...)`（教材按 node_id 拉取）
  - `list_collections()` / `delete_collection(name)`
- metadata 须为 str/int/float/bool，复杂类型转 JSON 字符串（`_sanitize_metadata_value`）。

### `llm_service.py` · LLMService
- OpenAI 兼容客户端（`LLM_BASE_URL` 默认火山方舟，`LLM_MODEL` 默认 `doubao-seed-1-6-lite-251015`；智谱 GLM 等厂商可换）。
- `rewrite_query(query, subject)` — 查询改写。
- `rag_chat(query, context, history, stream)` — 问答（流式/非流式）。
- `rag_explain(question, context, stream, user_answer, chapter)` — 题目解析。
- `rag_diagnose(question, context, user_answer, chapter)` — 错因诊断（JSON）。
- `_chat_stream` 用 `asyncio.to_thread` 包装同步流，finally 关闭迭代器防线程池耗尽。

### `reranker_service.py` · RerankerService
- Jina `jina-reranker-v2-base-multilingual`，`top_n`。
- `rerank(query, documents, top_n)` — 缺失 `JINA_API_KEY` 则跳过。

## 3. 检索质量链路 `_retrieve_context(query, subject)`

```
查询 → 查询改写(ENABLE_QUERY_REWRITING, 失败用原查询)
     → embedding-2 向量化
     → knowledge + textbook + questions 三 collection top20(RERANK_TOP_K)
     → questions 文本截断至 500 字符
     → 原始 score 排序
     → Jina 重排序 top5(RERANK_TOP_N, ENABLE_RERANKING, 失败降级原始排序)
     → 组装 context + sources
```
> RAG 内容与用户输入在 prompt 中必须用 XML 标签隔离（`<retrieved_context>`、`<user_question>`）。

## 4. HTTP 端点

### RAG 高级接口（主后端代理调用）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/rag/search` | 向量检索 |
| POST | `/api/rag/batch-search` | 批量检索（≤10 queries） |
| POST | `/api/rag/documents` | 文档上传（≤512 docs） |
| POST | `/api/rag/chat` | 知识问答（SSE 流式） |
| POST | `/api/rag/explain` | 题目解析（mode: explain/diagnose，SSE） |
| POST | `/api/rag/textbook/by-node` | 按 node_id 拉教材 chunks（**不耗配额**） |

### 原生/低层接口
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/embeddings` | 生成 embeddings |
| POST | `/collections/{name}/documents` | 直接写入 documents |
| POST | `/collections/{name}/search` | 原生搜索 |
| GET | `/collections` | 列出 collection |
| DELETE | `/collections/{name}` | 删除 collection |
| GET | `/health` | 健康检查 |

## 5. 输入校验（防滥用）

- `topK` / `top_k`：1–100。
- `query`：≤ 2000 字符；`batch queries`：≤10 个、每个 ≤2000。
- `history`：≤20 条，仅 `user/assistant`，每条 ≤4000。
- `question`：payload 序列化 ≤8000，text ≤4000。
- `documents`：单文档 text ≤8000。
- `textbook/by-node`：`subject` 白名单限制、`node_id` 正则校验、offset/limit 范围限制。

## 6. 限流与配额说明

- RAG 后端**只做 API Key 鉴权**，不做用户配额限流。
- 用户级配额（按 `user_id`）由**主后端** `rag_proxy.py` 统一管理（见 [03-backend-main](03-backend-main.md)），额度记录在 SQLite `llm_usage` 表。
- `textbook/by-node` 不消耗 LLM 配额（基础教材阅读行为）。

## 7. 配置（`.env.example`）

`EMBEDDING_BACKEND=local`、`LOCAL_EMBEDDING_MODEL=BAAI/bge-small-zh-v1.5`、`HF_ENDPOINT`（国内镜像）、`LLM_BASE_URL`、`LLM_API_KEY`（兼容回退 `ZHIPU_API_KEY`）、`LLM_MODEL=doubao-seed-1-6-lite-251015`、在线 embedding 可选 `EMBEDDING_BASE_URL`/`EMBEDDING_API_KEY`/`EMBEDDING_MODEL=embedding-2`、`CHROMA_PERSIST_DIR=./data`、`SERVER_PORT=8000`、`RAG_API_KEY`、`ENABLE_QUERY_REWRITING`、`ENABLE_RERANKING`、`JINA_API_KEY`、`RERANK_TOP_K=20`、`RERANK_TOP_N=5`。

## 8. 依赖

`fastapi / uvicorn / chromadb / fastembed / python-dotenv / pydantic / httpx`（见 `requirements.txt`；`zhipuai` 死依赖已移除，LLM 走 OpenAI 兼容客户端）。

## 9. 测试（`tests/`）

覆盖：Chroma 服务、embedding、输入限制、LLM 流式清理、textbook 端点、upsert、API Key 校验、explain 端点、prompt 构造。
运行：`cd backend_rag && .venv/bin/pytest`。