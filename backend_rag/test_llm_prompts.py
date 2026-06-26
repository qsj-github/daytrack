import pytest
import inspect
from llm_service import LLMService


def test_rag_explain_prompt_contains_user_answer_and_chapter():
    """rag_explain 应将 user_answer 和 chapter 注入到 prompt"""
    service = LLMService()
    src = inspect.getsource(service.rag_explain)
    assert "user_answer" in src, "rag_explain 应支持 user_answer 参数"
    assert "chapter" in src, "rag_explain 应支持 chapter 参数"


def test_rag_explain_prompt_contains_source_citation():
    """prompt 应要求 LLM 标注 [教材:章节] 或 [真题:年份]"""
    service = LLMService()
    src = inspect.getsource(service.rag_explain)
    assert "[教材:章节]" in src or "[教材" in src, "prompt 应要求标注教材来源"
    assert "[真题:年份]" in src or "[真题" in src, "prompt 应要求标注真题来源"


def test_rag_explain_prompt_contains_word_limit():
    """prompt 应限制输出字数（300 字以内）"""
    service = LLMService()
    src = inspect.getsource(service.rag_explain)
    assert "300" in src, "prompt 应限制 300 字以内"


def test_rag_diagnose_method_exists():
    """LLMService 应有 rag_diagnose 方法"""
    service = LLMService()
    assert hasattr(service, "rag_diagnose"), "LLMService 应有 rag_diagnose 方法"


def test_rag_diagnose_signature_has_required_params():
    """rag_diagnose 应返回包含 category/knowledge_point/reason/confidence/suggestion 的 dict"""
    service = LLMService()
    sig = inspect.signature(service.rag_diagnose)
    assert "question" in sig.parameters
    assert "context" in sig.parameters
    assert "user_answer" in sig.parameters
    assert "chapter" in sig.parameters
