"""供应商级错误归类单测：余额/密钥类 vs 网络/临时类。"""
import pytest

from embedding_service import LLMProviderError, is_provider_error


class _FakeError(Exception):
    pass


def test_provider_error_detects_balance_and_key_issues():
    # 余额不足（智谱 code 1113 / 429）
    assert is_provider_error(_FakeError('Error code: 429, 余额不足或无可用资源包'))
    assert is_provider_error(_FakeError('余额不足'))  # 直接命中中文关键
    # 密钥无效 / 无权限
    assert is_provider_error(_FakeError('401 unauthorized invalid api key'))
    assert is_provider_error(_FakeError('403 forbidden'))
    assert is_provider_error(LLMProviderError('429 rate limit exceeded'))


def test_provider_error_ignores_transient_failures():
    # 网络抖动 / 超时 / 服务方临时 5xx 不应归类为供应商级（应可重试）
    assert not is_provider_error(_FakeError('Connection timed out'))
    assert not is_provider_error(_FakeError('502 Bad Gateway upstream'))
    assert not is_provider_error(_FakeError('JSON decode error'))
    assert not is_provider_error(_FakeError(''))