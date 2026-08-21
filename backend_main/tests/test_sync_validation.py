"""同步接口输入校验测试 — 验证 data 大小与 answered_at 上限。

背景（bug fix）：data 无大小上限时注册用户可持续写入超大 payload 耗尽磁盘；
answered_at 超大值会使 datetime.fromtimestamp 抛 OverflowError 导致整批 500。

运行: cd backend_main && python -m pytest tests/test_sync_validation.py -v
"""
import pytest
from pydantic import ValidationError

from routers.sync import PracticeRecordSync, MAX_RECORD_DATA_BYTES


def test_normal_record_accepted():
    record = PracticeRecordSync(
        question_id="q-1",
        subject="408",
        is_correct=True,
        answered_at=1700000000000,
        data={"userAnswer": "A", "sm2": {"ef": 2.5}},
    )
    assert record.data["userAnswer"] == "A"


def test_data_over_size_limit_rejected():
    big = "x" * (MAX_RECORD_DATA_BYTES + 1)
    with pytest.raises(ValidationError, match="too large"):
        PracticeRecordSync(
            question_id="q-1", subject="408", is_correct=True, data={"blob": big}
        )


def test_answered_at_far_future_rejected():
    """超大时间戳会导致 fromtimestamp OverflowError，应在入口拦截。"""
    with pytest.raises(ValidationError):
        PracticeRecordSync(
            question_id="q-1", subject="408", is_correct=True, answered_at=99999999999999999
        )


def test_answered_at_reasonable_future_accepted():
    """客户端时钟少量超前（<1 天）应被容忍。"""
    import time
    record = PracticeRecordSync(
        question_id="q-1",
        subject="408",
        is_correct=True,
        answered_at=int(time.time() * 1000) + 3600 * 1000,  # +1 小时
    )
    assert record.answered_at > 0


def test_non_serializable_data_rejected():
    with pytest.raises(ValidationError, match="JSON-serializable"):
        PracticeRecordSync(
            question_id="q-1", subject="408", is_correct=True, data={"bad": object()}
        )
