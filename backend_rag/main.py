import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, HTTPException, Request, Depends, Security
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, field_validator
from config import (
    SERVER_PORT, RAG_API_KEY,
    ENABLE_QUERY_REWRITING, ENABLE_RERANKING, JINA_API_KEY,
    RERANK_TOP_K, RERANK_TOP_N,
)
from embedding_service import EmbeddingService
from chroma_service import ChromaService
from llm_service import LLMService
from reranker_service import RerankerService

# Simple in-memory rate limiter for endpoints
# 注意：基于 IP 的限流在主后端转发场景下会失效（request.client.host 永远是代理 IP，
# 所有用户共享同一个限流桶）。真正的限流由主后端按 user_id 统一管理，
# RAG 后端只做 API Key 鉴权。以下限流函数与状态保留以便未来需要时启用，
# 当前各端点不再调用。
_search_rate_limits: dict[str, list[float]] = defaultdict(list)
_upload_rate_limits: dict[str, list[float]] = defaultdict(list)
SEARCH_RATE_LIMIT_WINDOW = 60  # seconds
SEARCH_RATE_LIMIT_MAX = 30  # requests per window per IP
UPLOAD_RATE_LIMIT_WINDOW = 60  # seconds
UPLOAD_RATE_LIMIT_MAX = 10  # uploads per window per IP

# questions collection（历年真题）单条文本截断长度，避免 LLM context 超长
QUESTION_TEXT_MAX_CHARS = 500

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

embedding_service: EmbeddingService = None
chroma_service: ChromaService = None
llm_service: LLMService = None
reranker_service: RerankerService = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global embedding_service, chroma_service, llm_service, reranker_service
    logger.info("Starting RAG backend service...")
    embedding_service = EmbeddingService()
    chroma_service = ChromaService()
    llm_service = LLMService()
    reranker_service = RerankerService()
    logger.info("Services initialized successfully")
    yield
    logger.info("Shutting down RAG backend service...")


_is_production = os.getenv("ENV") == "production"
app = FastAPI(
    title="DayTrack RAG Backend",
    description="RAG backend service with embedding and vector search",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
)

security = HTTPBearer(auto_error=False)


def _prune_rate_limit_keys(limits: dict[str, list[float]], window: float, now: float) -> None:
    """清理过期的限流 key，避免内存无限增长。"""
    expired = [
        key for key, timestamps in limits.items()
        if not any(now - t < window for t in timestamps)
    ]
    for key in expired:
        del limits[key]


def _check_rate_limit(
    request: Request,
    limits: dict[str, list[float]],
    window: float,
    max_requests: int,
    prefix: str,
    detail: str,
) -> None:
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    key = f"{prefix}:{client_ip}"
    _prune_rate_limit_keys(limits, window, now)
    limits[key] = [t for t in limits[key] if now - t < window]
    if len(limits[key]) >= max_requests:
        raise HTTPException(status_code=429, detail=detail)
    limits[key].append(now)


def _check_search_rate_limit(request: Request) -> None:
    _check_rate_limit(
        request,
        _search_rate_limits,
        SEARCH_RATE_LIMIT_WINDOW,
        SEARCH_RATE_LIMIT_MAX,
        "search",
        "Too many search requests, try again later",
    )


def _check_upload_rate_limit(request: Request) -> None:
    _check_rate_limit(
        request,
        _upload_rate_limits,
        UPLOAD_RATE_LIMIT_WINDOW,
        UPLOAD_RATE_LIMIT_MAX,
        "upload",
        "Too many upload requests, try again later",
    )


async def verify_api_key(
    credentials: HTTPAuthorizationCredentials = Security(security),
):
    if not RAG_API_KEY:
        raise HTTPException(status_code=503, detail="RAG_API_KEY not configured on server")
    if not credentials or not hmac.compare_digest(credentials.credentials, RAG_API_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


ALLOWED_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

# 生产环境CORS安全校验
if _is_production:
    for origin in ALLOWED_ORIGINS:
        if "localhost" in origin or "127.0.0.1" in origin:
            import warnings
            warnings.warn(f"生产环境CORS包含localhost地址: {origin}，请确认是否为调试遗留")


def _sanitize_metadata_value(value):
    """Chroma 只接受 str/int/float/bool，复杂类型转成 JSON 字符串。"""
    if value is None:
        return ""
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _normalize_metadata(metadata: dict) -> dict:
    """清洗 metadata：去掉空 key，确保值类型合法。"""
    normalized = {}
    for key, value in metadata.items():
        if not key or not isinstance(key, str):
            continue
        clean_key = key.strip()
        if not clean_key:
            continue
        normalized[clean_key] = _sanitize_metadata_value(value)
    return normalized


def _normalize_upload_doc(doc: dict, index: int) -> dict:
    """兼容数据管道输出：支持 content/text，收集顶层字段作为 metadata，补全 id。"""
    if not isinstance(doc, dict):
        raise ValueError(f"Document at index {index} is not a dict")

    text = (doc.get("text") or doc.get("content") or "").strip()
    if not text:
        raise ValueError(f"Document at index {index} has empty text")

    doc_id = doc.get("id") or ""
    if not doc_id:
        doc_id = hashlib.md5(f"{index}:{text}".encode("utf-8")).hexdigest()

    # 优先使用显式 metadata，否则把非文本/嵌入字段收集为 metadata
    metadata = dict(doc.get("metadata") or {})
    reserved = {"id", "text", "content", "embedding"}
    for key, value in doc.items():
        if key in reserved or key.startswith("_"):
            continue
        if key not in metadata:
            metadata[key] = value

    return {
        "id": str(doc_id),
        "text": text,
        "metadata": _normalize_metadata(metadata),
    }


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    logger.info(
        f"{request.method} {request.url.path} - "
        f"Status: {response.status_code} - "
        f"Time: {process_time:.4f}s"
    )
    return response


class EmbeddingRequest(BaseModel):
    texts: list[str]


class DocumentItem(BaseModel):
    id: str
    text: str
    embedding: list[float] = None
    metadata: dict = {}


class DocumentAddRequest(BaseModel):
    documents: list[DocumentItem]


class SearchRequest(BaseModel):
    query: list[float]
    top_k: int = 5
    filter: dict = None

    @field_validator('top_k')
    @classmethod
    def validate_top_k(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError("top_k must be between 1 and 100")
        return v


class RAGSearchRequest(BaseModel):
    query: str
    collection: str = None
    topK: int = 5
    filter: dict = None

    @field_validator('query')
    @classmethod
    def validate_query(cls, v: str) -> str:
        if len(v) > 2000:
            raise ValueError("Query must be 2000 characters or fewer")
        return v

    @field_validator('topK')
    @classmethod
    def validate_top_k(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError("top_k must be between 1 and 100")
        return v


class RAGBatchSearchRequest(BaseModel):
    queries: list[str]
    collection: str = None
    topK: int = 5
    filter: dict = None

    @field_validator('queries')
    @classmethod
    def validate_queries(cls, v: list[str]) -> list[str]:
        if len(v) > 10:
            raise ValueError("Maximum 10 queries per batch")
        for q in v:
            if len(q) > 2000:
                raise ValueError("Each query must be 2000 characters or fewer")
        return v

    @field_validator('topK')
    @classmethod
    def validate_top_k(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError("top_k must be between 1 and 100")
        return v


class RAGDocumentUploadRequest(BaseModel):
    collection: str
    documents: list[dict]


class ChatRequest(BaseModel):
    query: str
    subject: str = None
    history: list[dict] = []
    stream: bool = False

    @field_validator('query')
    @classmethod
    def validate_query(cls, v: str) -> str:
        if len(v) > 2000:
            raise ValueError("Query must be 2000 characters or fewer")
        return v

    @field_validator('subject')
    @classmethod
    def validate_subject(cls, v):
        if v is not None and len(v) > 100:
            raise ValueError("Subject must be 100 characters or fewer")
        return v

    @field_validator('history')
    @classmethod
    def validate_history(cls, v: list[dict]) -> list[dict]:
        if len(v) > 20:
            raise ValueError("Maximum 20 history messages")
        allowed_roles = {"user", "assistant"}
        for msg in v:
            if not isinstance(msg, dict):
                raise ValueError("Each history item must be a dict")
            if msg.get("role") not in allowed_roles:
                raise ValueError("Invalid role in history: only 'user' and 'assistant' are allowed")
            content = msg.get("content", "")
            if isinstance(content, str) and len(content) > 4000:
                raise ValueError("Each history message must be 4000 characters or fewer")
        return v


class ExplainRequest(BaseModel):
    question: dict
    subject: str = None
    stream: bool = False
    # 新增字段（向后兼容，旧请求不传不影响）
    mode: Literal["explain", "diagnose"] = "explain"
    user_answer: str | None = None
    chapter: str | None = None

    @field_validator('question')
    @classmethod
    def validate_question(cls, v: dict) -> dict:
        if not v:
            raise ValueError("question must not be empty")
        # 序列化后检查总大小，防止超大 payload
        import json as _json
        serialized = _json.dumps(v, ensure_ascii=False)
        if len(serialized) > 8000:
            raise ValueError("question payload must be 8000 characters or fewer")
        # 检查 text 字段长度
        text = v.get("text", "")
        if isinstance(text, str) and len(text) > 4000:
            raise ValueError("question.text must be 4000 characters or fewer")
        return v

    @field_validator('subject')
    @classmethod
    def validate_subject(cls, v):
        if v is not None and len(v) > 100:
            raise ValueError("Subject must be 100 characters or fewer")
        return v


class QuestionsRequest(BaseModel):
    topic: str
    subject: str = None
    count: int = 3
    stream: bool = False

    @field_validator('topic')
    @classmethod
    def validate_topic(cls, v: str) -> str:
        if len(v) > 500:
            raise ValueError("topic must be 500 characters or fewer")
        return v

    @field_validator('subject')
    @classmethod
    def validate_subject(cls, v):
        if v is not None and len(v) > 100:
            raise ValueError("Subject must be 100 characters or fewer")
        return v

    @field_validator('count')
    @classmethod
    def validate_count(cls, v: int) -> int:
        if v < 1 or v > 10:
            raise ValueError("count must be between 1 and 10")
        return v


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "rag-backend"}


@app.post("/api/rag/search")
async def rag_search(request: RAGSearchRequest, req: Request, _auth: None = Depends(verify_api_key)):
    # 限流由主后端按 user_id 统一管理，RAG 后端只做 API Key 鉴权
    try:
        query_embedding = (await asyncio.to_thread(
            embedding_service.embed_texts, [request.query]
        ))[0]
        if request.collection:
            results = await asyncio.to_thread(
                chroma_service.search,
                collection_name=request.collection,
                query=query_embedding,
                top_k=request.topK,
                filter=request.filter,
            )
        else:
            results = await asyncio.to_thread(
                chroma_service.search_all,
                query=query_embedding,
                top_k=request.topK,
                filter=request.filter,
            )
        return results
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.error("RAG search failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Search request failed")


@app.post("/api/rag/batch-search")
async def rag_batch_search(request: RAGBatchSearchRequest, req: Request, _auth: None = Depends(verify_api_key)):
    # 限流由主后端按 user_id 统一管理，RAG 后端只做 API Key 鉴权
    try:
        embeddings = await asyncio.to_thread(
            embedding_service.embed_texts, request.queries
        )

        async def _search_one(query_embedding: list[float]) -> list[dict]:
            if request.collection:
                return await asyncio.to_thread(
                    chroma_service.search,
                    collection_name=request.collection,
                    query=query_embedding,
                    top_k=request.topK,
                    filter=request.filter,
                )
            return await asyncio.to_thread(
                chroma_service.search_all,
                query=query_embedding,
                top_k=request.topK,
                filter=request.filter,
            )

        all_results = await asyncio.gather(*[_search_one(emb) for emb in embeddings])
        return all_results
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.error("RAG batch search failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Batch search request failed")


@app.post("/api/rag/documents")
async def rag_add_documents(
    request: RAGDocumentUploadRequest,
    req: Request,
    _auth: None = Depends(verify_api_key),
):
    # 限流由主后端按 user_id 统一管理，RAG 后端只做 API Key 鉴权
    if not request.documents:
        return {"status": "success", "count": 0, "errors": []}

    normalized = []
    errors = []
    for i, doc in enumerate(request.documents):
        try:
            normalized.append(_normalize_upload_doc(doc, i))
        except ValueError as e:
            errors.append({"index": i, "error": str(e)})

    if not normalized:
        raise HTTPException(status_code=400, detail={"message": "No valid documents", "errors": errors})

    try:
        chroma_service.create_collection(request.collection)
        texts = [doc["text"] for doc in normalized]
        embeddings = await asyncio.to_thread(embedding_service.embed_texts, texts)
        enriched = []
        for doc, emb in zip(normalized, embeddings):
            enriched.append({
                "id": doc["id"],
                "text": doc["text"],
                "embedding": emb,
                "metadata": doc["metadata"],
            })
        chroma_service.add_documents(request.collection, enriched)
        return {"status": "success", "count": len(enriched), "errors": errors}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.error("RAG document upload failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Document upload failed")


@app.post("/embeddings")
async def create_embeddings(
    request: EmbeddingRequest,
    _auth: None = Depends(verify_api_key),
):
    if not request.texts:
        return {"embeddings": [], "count": 0}
    try:
        embeddings = await asyncio.to_thread(embedding_service.embed_texts, request.texts)
        return {"embeddings": embeddings, "count": len(embeddings)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.error("Embedding generation failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Embedding generation failed")


@app.post("/collections/{name}/documents")
async def add_documents(
    name: str,
    request: DocumentAddRequest,
    _auth: None = Depends(verify_api_key),
):
    if not request.documents:
        return {"status": "success", "count": 0}
    try:
        chroma_service.create_collection(name)
        documents = [doc.model_dump() for doc in request.documents]
        chroma_service.add_documents(name, documents)
        return {"status": "success", "count": len(documents)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.error("Failed to add documents", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to add documents")


@app.post("/collections/{name}/search")
async def search_documents(name: str, request: SearchRequest, _auth: None = Depends(verify_api_key)):
    try:
        results = chroma_service.search(
            collection_name=name,
            query=request.query,
            top_k=request.top_k,
            filter=request.filter
        )
        return {"results": results, "count": len(results)}
    except Exception:
        logger.error("Search failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Search request failed")


@app.get("/collections")
async def list_collections(_auth: None = Depends(verify_api_key)):
    try:
        collections = chroma_service.list_collections()
        return {"collections": collections, "count": len(collections)}
    except Exception:
        logger.error("Failed to list collections", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to list collections")


@app.delete("/collections/{name}")
async def delete_collection(name: str, _auth: None = Depends(verify_api_key)):
    try:
        chroma_service.delete_collection(name)
        return {"status": "success", "message": f"Collection '{name}' deleted"}
    except Exception:
        logger.error("Failed to delete collection", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete collection")


# ==================== LLM 编排层 & 检索质量提升 ====================


async def _retrieve_context(query: str, subject: str = None) -> tuple[str, list[dict]]:
    """检索上下文：查询改写 → 向量检索 → 重排序。
    返回 (context_text, sources_list)。
    降级策略：查询改写失败用原查询；重排序失败用原始排序；检索无结果返回空。
    """
    search_query = query

    # 查询改写（失败则降级为原始查询）
    if ENABLE_QUERY_REWRITING:
        try:
            rewritten = await llm_service.rewrite_query(query, subject)
            if rewritten and rewritten.strip():
                search_query = rewritten.strip()
                logger.info("Query rewritten: %s -> %s", query, search_query)
        except Exception:
            logger.warning("Query rewriting failed, using original query", exc_info=True)

    # 向量检索 knowledge + textbook + questions 三个 collection
    query_embedding = (await asyncio.to_thread(
        embedding_service.embed_texts, [search_query]
    ))[0]

    raw_results = []
    for collection_name in ["knowledge", "textbook", "questions"]:
        try:
            results = await asyncio.to_thread(
                chroma_service.search,
                collection_name=collection_name,
                query=query_embedding,
                top_k=RERANK_TOP_K,
            )
            for r in results:
                r["collection"] = collection_name
                # questions collection（历年真题）内容可能很长（题干+选项+答案+解析），
                # 截断单条文本以控制 LLM context 总长度
                if collection_name == "questions" and isinstance(r.get("text"), str):
                    text = r["text"]
                    if len(text) > QUESTION_TEXT_MAX_CHARS:
                        r["text"] = text[:QUESTION_TEXT_MAX_CHARS] + "…"
            raw_results.extend(results)
        except Exception:
            logger.warning("Search in collection '%s' failed", collection_name, exc_info=True)

    if not raw_results:
        return "", []

    # 按原始向量相似度 score 排序
    raw_results.sort(key=lambda x: x.get("score", 0), reverse=True)

    # Jina 重排序（失败则降级为原始排序）
    if ENABLE_RERANKING and JINA_API_KEY:
        documents = [r["text"] for r in raw_results]
        rerank_result = await reranker_service.rerank(
            query=search_query, documents=documents, top_n=RERANK_TOP_N
        )
        if rerank_result:
            sources = []
            for item in rerank_result:
                idx = item["index"]
                if idx is not None and 0 <= idx < len(raw_results):
                    orig = raw_results[idx]
                    sources.append({
                        "text": orig["text"],
                        "score": item["relevance_score"],
                        "collection": orig.get("collection", ""),
                        "metadata": orig.get("metadata", {}),
                    })
            if sources:
                context = "\n\n".join(s["text"] for s in sources)
                return context, sources

    # 降级：使用原始排序的前 N 条
    top_results = raw_results[:RERANK_TOP_N]
    sources = [
        {
            "text": r["text"],
            "score": r.get("score", 0),
            "collection": r.get("collection", ""),
            "metadata": r.get("metadata", {}),
        }
        for r in top_results
    ]
    context = "\n\n".join(s["text"] for s in sources)
    return context, sources


def _parse_questions_json(raw: str) -> list[dict]:
    """解析 LLM 返回的题目 JSON，容错处理 markdown 代码块。"""
    text = raw.strip()
    # 去除可能的 markdown 代码块标记
    if text.startswith("```"):
        lines = text.split("\n")
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    try:
        questions = json.loads(text)
        if isinstance(questions, list):
            return questions
        return []
    except json.JSONDecodeError:
        logger.error("Failed to parse questions JSON: %s", text[:200])
        return []


def _format_sources(sources: list[dict]) -> list[dict]:
    """格式化 sources 供响应使用。"""
    return [
        {
            "text": s.get("text", ""),
            "score": s.get("score", 0),
            "collection": s.get("collection", ""),
            "metadata": s.get("metadata", {}),
        }
        for s in sources
    ]


@app.post("/api/rag/chat")
async def rag_chat(request: ChatRequest, req: Request, _auth: None = Depends(verify_api_key)):
    """知识问答：检索 → LLM 生成回答，支持流式 SSE。"""
    # 限流由主后端按 user_id 统一管理，RAG 后端只做 API Key 鉴权
    try:
        context, sources = await _retrieve_context(request.query, request.subject)
        formatted_sources = _format_sources(sources)

        if request.stream:
            return StreamingResponse(
                _rag_chat_stream(request.query, context, request.history, formatted_sources),
                media_type="text/event-stream",
            )

        # 非流式：L1 降级 - LLM 失败返回检索结果
        try:
            answer = await llm_service.rag_chat(
                query=request.query, context=context,
                history=request.history, stream=False,
            )
        except Exception:
            logger.error("LLM rag_chat failed", exc_info=True)
            answer = "AI 暂不可用，以下是相关知识点"

        return {"answer": answer, "sources": formatted_sources}
    except HTTPException:
        raise
    except Exception:
        logger.error("RAG chat failed", exc_info=True)
        raise HTTPException(status_code=500, detail="RAG chat request failed")


async def _rag_chat_stream(query: str, context: str, history: list[dict], sources: list[dict]):
    """SSE 流式输出 RAG 问答。"""
    try:
        gen = await llm_service.rag_chat(
            query=query, context=context, history=history, stream=True
        )
        async for token in gen:
            data = json.dumps({"type": "token", "content": token}, ensure_ascii=False)
            yield f"data: {data}\n\n"
    except Exception:
        logger.error("LLM streaming chat failed", exc_info=True)
        error_data = json.dumps(
            {"type": "token", "content": "AI 暂不可用，以下是相关知识点"},
            ensure_ascii=False,
        )
        yield f"data: {error_data}\n\n"
    # 结束信号，附带 sources
    done_data = json.dumps({"type": "done", "sources": sources}, ensure_ascii=False)
    yield f"data: {done_data}\n\n"


@app.post("/api/rag/explain")
async def rag_explain(request: ExplainRequest, req: Request, _auth: None = Depends(verify_api_key)):
    """题目解析：检索 → LLM 增强解析，支持流式 SSE 与 diagnose 模式。"""
    try:
        query_text = request.question.get("text", "")
        context, sources = await _retrieve_context(query_text, request.subject)
        formatted_sources = _format_sources(sources)

        # diagnose 模式：非流式 JSON 诊断
        if request.mode == "diagnose":
            try:
                result = await llm_service.rag_diagnose(
                    question=request.question,
                    context=context,
                    user_answer=request.user_answer,
                    chapter=request.chapter,
                )
            except Exception:
                logger.error("LLM rag_diagnose failed", exc_info=True)
                raise HTTPException(status_code=503, detail="AI 诊断服务暂不可用")
            return result

        # explain 模式：流式或非流式
        if request.stream:
            return StreamingResponse(
                _rag_explain_stream(request.question, context, formatted_sources,
                                    user_answer=request.user_answer, chapter=request.chapter),
                media_type="text/event-stream",
            )

        # 非流式 explain：L1 降级
        try:
            answer = await llm_service.rag_explain(
                question=request.question, context=context, stream=False,
                user_answer=request.user_answer, chapter=request.chapter,
            )
        except Exception:
            logger.error("LLM rag_explain failed", exc_info=True)
            answer = "AI 暂不可用，以下是相关知识点"

        return {"answer": answer, "sources": formatted_sources}
    except HTTPException:
        raise
    except Exception:
        logger.error("RAG explain failed", exc_info=True)
        raise HTTPException(status_code=500, detail="RAG explain request failed")


async def _rag_explain_stream(question: dict, context: str, sources: list[dict],
                               user_answer: str | None = None, chapter: str | None = None):
    """SSE 流式输出题目解析。"""
    try:
        gen = await llm_service.rag_explain(
            question=question, context=context, stream=True,
            user_answer=user_answer, chapter=chapter,
        )
        async for token in gen:
            data = json.dumps({"type": "token", "content": token}, ensure_ascii=False)
            yield f"data: {data}\n\n"
    except Exception:
        logger.error("LLM streaming explain failed", exc_info=True)
        error_data = json.dumps(
            {"type": "token", "content": "AI 暂不可用，以下是相关知识点"},
            ensure_ascii=False,
        )
        yield f"data: {error_data}\n\n"
    done_data = json.dumps({"type": "done", "sources": sources}, ensure_ascii=False)
    yield f"data: {done_data}\n\n"


@app.post("/api/rag/questions")
async def rag_questions(request: QuestionsRequest, req: Request, _auth: None = Depends(verify_api_key)):
    """AI 出题：检索 → LLM 生成题目，返回 JSON。"""
    # 限流由主后端按 user_id 统一管理，RAG 后端只做 API Key 鉴权
    try:
        context, sources = await _retrieve_context(request.topic, request.subject)
        formatted_sources = _format_sources(sources)

        try:
            raw_json = await llm_service.rag_generate_questions(
                topic=request.topic, context=context, count=request.count
            )
        except Exception:
            logger.error("LLM rag_generate_questions failed", exc_info=True)
            raise HTTPException(status_code=503, detail="AI 出题服务暂不可用")

        questions = _parse_questions_json(raw_json)
        # 为每道题附加来源信息（取检索结果的第一条）
        top_source = formatted_sources[0] if formatted_sources else None
        for q in questions:
            q["source"] = top_source

        return {"questions": questions}
    except HTTPException:
        raise
    except Exception:
        logger.error("RAG questions failed", exc_info=True)
        raise HTTPException(status_code=500, detail="RAG questions request failed")


class TextbookByNodeRequest(BaseModel):
    subject: str
    node_id: str
    offset: int = 0
    limit: int = 5

    @field_validator('subject')
    @classmethod
    def validate_subject(cls, v: str) -> str:
        allowed = {"wangdao-structures"}
        if v not in allowed:
            raise ValueError(f"subject must be one of {allowed}")
        return v

    @field_validator('node_id')
    @classmethod
    def validate_node_id(cls, v: str) -> str:
        # 允许字母+数字+点+连字符（如 ds-1.1-concept-0），禁止特殊字符
        if not re.match(r'^[a-z]+-[\d.]+-?[a-z0-9.-]*$', v):
            raise ValueError("invalid node_id format")
        return v

    @field_validator('offset')
    @classmethod
    def validate_offset(cls, v: int) -> int:
        if v < 0 or v > 1000:
            raise ValueError("offset must be between 0 and 1000")
        return v

    @field_validator('limit')
    @classmethod
    def validate_limit(cls, v: int) -> int:
        if v < 1 or v > 20:
            raise ValueError("limit must be between 1 and 20")
        return v


@app.post("/api/rag/textbook/by-node")
async def textbook_by_node(
    request: TextbookByNodeRequest,
    _auth: None = Depends(verify_api_key),
):
    """按知识点节点 ID 拉取教材 chunks（不调用 LLM，不消耗配额）。

    使用 ChromaDB get(where=...) 直接按 metadata 过滤，按 chunk_id 排序返回。
    教材阅读是基础学习行为，应免费且不限次。

    注意：只用 node_id 过滤。node_id 自带科目前缀（ds-/os-/co-/network-），
    全局唯一，无需再按 subject 过滤；且数据管道写入的 subject 是中文（如"数据结构"），
    与前端传入的英文 code（如 wangdao-structures）不匹配，加上反而查不到。
    """
    try:
        all_chunks = await asyncio.to_thread(
            chroma_service.get_by_metadata,
            collection_name="textbook",
            where={"node_id": request.node_id},
        )
    except Exception:
        logger.error("textbook_by_node retrieval failed", exc_info=True)
        raise HTTPException(status_code=500, detail="Textbook retrieval failed")

    if not all_chunks:
        return {
            "chunks": [],
            "total": 0,
            "has_more": False,
            "node_id": request.node_id,
        }

    # 按 chunk_id 排序（chunker 输出 id 形如 "ds-1.1-concept" 或 "ds-1.1-concept-0"）
    def _sort_key(chunk):
        cid = chunk.get("id", "")
        # 按数字段排序：ds-1.1-concept-0 → [1, 1, 0]
        nums = []
        for part in cid.replace("-", ".").split("."):
            try:
                nums.append(int(part))
            except ValueError:
                nums.append(0)
        return nums

    all_chunks_sorted = sorted(all_chunks, key=_sort_key)
    total = len(all_chunks_sorted)
    page = all_chunks_sorted[request.offset : request.offset + request.limit]
    has_more = (request.offset + request.limit) < total

    return {
        "chunks": [
            {
                "id": c.get("id", ""),
                "text": c.get("text", ""),
                "section": c.get("metadata", {}).get("section", ""),
                "section_name": c.get("metadata", {}).get("section_name", ""),
                "node_id": c.get("metadata", {}).get("node_id", ""),
            }
            for c in page
        ],
        "total": total,
        "has_more": has_more,
        "node_id": request.node_id,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=SERVER_PORT)
