import pytest
from pydantic import ValidationError
from main import ExplainRequest


def test_explain_request_接受_mode_字段():
    """ExplainRequest 应支持 mode 字段，默认 explain"""
    req = ExplainRequest(
        question={"text": "测试题"},
        mode="diagnose",
    )
    assert req.mode == "diagnose"


def test_explain_request_默认_mode_为_explain():
    """不传 mode 时默认 explain"""
    req = ExplainRequest(question={"text": "测试题"})
    assert req.mode == "explain"


def test_explain_request_接受_chapter_和_user_answer():
    """应支持 chapter 和 user_answer 字段"""
    req = ExplainRequest(
        question={"text": "测试题"},
        chapter="进程管理",
        user_answer="A",
    )
    assert req.chapter == "进程管理"
    assert req.user_answer == "A"


def test_explain_request_非法_mode_报错():
    """mode 只能是 explain 或 diagnose"""
    with pytest.raises(ValidationError):
        ExplainRequest(question={"text": "测试题"}, mode="invalid")
