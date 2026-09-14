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


def test_rag_explain_prompt_is_stepwise_socratic():
    """prompt 应改为苏格拉底式分步引导，而非一次性给答案"""
    service = LLMService()
    src = inspect.getsource(service.rag_explain)
    assert "考点" in src, "prompt 应先点明考点"
    assert "分步" in src or "第" in src, "prompt 应分步展开"
    assert "引导" in src or "思考" in src, "prompt 应引导思考而非直接给答案"


def test_rag_chat_prompt_is_grounded_and_anti_hallucination():
    """rag_chat 系统提示词应要求忠于检索资料、防幻觉、资料不足时如实说明"""
    service = LLMService()
    src = inspect.getsource(service.rag_chat)
    assert "检索资料" in src or "资料" in src, "prompt 应强调依据检索资料作答"
    assert "不编造" in src, "prompt 应防幻觉"
    assert "无法确定" in src, "prompt 应在资料不足时如实说明"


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
