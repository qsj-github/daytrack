#!/usr/bin/env python3
"""
DayTrack AI Tutor Service — FastAPI 主入口

启动方式：
  python main.py                    # 开发模式
  uvicorn main:app --host 0.0.0.0 --port 8765  # 生产模式

健康检查：
  curl http://localhost:8765/api/health

智能答疑：
  curl -X POST http://localhost:8765/api/ask-with-question \
    -H "Content-Type: application/json" \
    -d '{
      "question": "FCFS 怎么算？",
      "subject": "operating-system",
      "currentQuestion": {
        "id": "textbook-os-001",
        "question": "...",
        "options": ["A...", "B..."],
        "answer": "A",
        "explanation": "..."
      }
    }'
"""

from __future__ import annotations
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from embedder import Embedder
from vector_store import VectorStore
from llm_client import LLMClient
from rag_engine import RAGEngine
from data_loader import DataLoader
from models import (
    AskRequest,
    AskWithQuestionRequest,
    AskResponse,
    SourceItem,
    HealthResponse,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("ai-tutor")

# ─── 全局单例 ─────────────────────────────────────
embedder: Embedder | None = None
vector_store: VectorStore | None = None
llm_client: LLMClient | None = None
rag_engine: RAGEngine | None = None


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator:
    """应用生命周期管理"""
    global embedder, vector_store, llm_client, rag_engine

    logger.info("=" * 50)
    logger.info("DayTrack AI Tutor Service 启动中...")

    embedder = Embedder()
    embedder.load()
    logger.info("✓ Embedding 模型已加载")

    vector_store = VectorStore(embedder)
    db_count = vector_store.count()

    if db_count["textbook"] == 0 and db_count["questions"] == 0:
        logger.info("知识库为空，正在自动导入数据...")
        loader = DataLoader(embedder, vector_store)
        loader.load_all()
    else:
        logger.info("知识库已有数据: textbook=%d, questions=%d",
                    db_count["textbook"], db_count["questions"])

    llm_client = LLMClient()
    if llm_client.is_ready:
        logger.info("✓ LLM 客户端已就绪")
    else:
        logger.warning("⚠ LLM 未配置，问答功能将返回错误提示")

    rag_engine = RAGEngine(embedder, vector_store, llm_client)

    logger.info("✓ 服务就绪，监听端口: %d", settings.SERVICE_PORT)
    logger.info("=" * 50)

    yield


app = FastAPI(
    title="DayTrack AI Tutor",
    description="基于 BGE-M3 + ChromaDB + DeepSeek 的考研智能答疑服务",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── 接口 ───────────────────────────────────────────

@app.get("/api/health", response_model=HealthResponse)
async def health():
    """健康检查"""
    counts = vector_store.count() if vector_store else {"textbook": 0, "questions": 0}
    return HealthResponse(
        status="ok",
        service="ai-tutor",
        embedding_model=settings.EMBEDDING_MODEL,
        total_chunks=counts["textbook"] + counts["questions"],
        llm_provider=settings.LLM_PROVIDER,
    )


@app.post("/api/ask", response_model=AskResponse)
async def ask(req: AskRequest):
    """
    通用 RAG 问答

    输入用户问题，返回基于教材知识和题库的增强回答。
    """
    if not rag_engine:
        raise HTTPException(status_code=503, detail="服务未就绪")

    if not req.question.strip():
        raise HTTPException(status_code=400, detail="问题不能为空")

    history = [{"role": m.role, "content": m.content} for m in req.history] if req.history else None
    answer, sources = rag_engine.ask(
        question=req.question,
        subject=req.subject,
        history=history,
    )
    return AskResponse(answer=answer, sources=sources)


@app.post("/api/ask-with-question", response_model=AskResponse)
async def ask_with_question(req: AskWithQuestionRequest):
    """
    针对当前题目的智能答疑

    与通用问答的区别：
      1. 检索时同时使用"题目原文 + 用户追问"做 query
      2. Prompt 中注入当前题目的完整上下文
      3. 优先推荐与本题知识点相似的题目
    """
    if not rag_engine:
        raise HTTPException(status_code=503, detail="服务未就绪")

    if not req.question.strip():
        raise HTTPException(status_code=400, detail="问题不能为空")

    history = [{"role": m.role, "content": m.content} for m in req.history] if req.history else None
    answer, sources = rag_engine.ask_with_question(
        question=req.question,
        current_question=req.currentQuestion,
        subject=req.subject,
        history=history,
    )
    return AskResponse(answer=answer, sources=sources)


@app.post("/api/reindex")
async def reindex(reset: bool = False):
    """
    重建知识库索引

    参数:
      reset: 是否清空后重建（默认增量导入）
    """
    global vector_store

    if not embedder or not vector_store:
        raise HTTPException(status_code=503, detail="服务未就绪")

    loader = DataLoader(embedder, vector_store)
    loader.load_all(reset=reset)
    counts = vector_store.count()
    return {"message": "重建完成", "textbook": counts["textbook"], "questions": counts["questions"]}


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=settings.SERVICE_PORT,
        reload=True,
        log_level="info",
    )
