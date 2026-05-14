"""
数据模型定义

前端 → 后端 / 后端 → 前端的全部消息格式
"""

from __future__ import annotations
from typing import Optional
from pydantic import BaseModel


class CurrentQuestion(BaseModel):
    """当前练习的题目上下文"""
    id: str
    question: str
    options: Optional[list[str]] = None
    answer: str
    explanation: Optional[str] = None
    subject: str = ""
    chapter: Optional[str] = None
    difficulty: str = "medium"


class ChatMessage(BaseModel):
    """对话消息"""
    role: str  # "user" | "assistant"
    content: str


class AskRequest(BaseModel):
    """通用 RAG 问答请求"""
    question: str
    subject: Optional[str] = None
    history: list[ChatMessage] = []


class AskWithQuestionRequest(BaseModel):
    """针对当前题目的智能答疑请求"""
    question: str
    subject: Optional[str] = None
    currentQuestion: CurrentQuestion
    history: list[ChatMessage] = []


class SourceItem(BaseModel):
    """引用来源"""
    title: str
    relevance: float
    excerpt: str
    source_type: str = ""  # "textbook" | "question" | "exam"


class AskResponse(BaseModel):
    """API 响应"""
    answer: str
    sources: list[SourceItem] = []


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "ai-tutor"
    embedding_model: str = ""
    total_chunks: int = 0
    llm_provider: str = ""
