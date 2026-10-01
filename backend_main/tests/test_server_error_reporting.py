"""服务端未处理异常落库（routers.errors.record_server_error）测试。

背景：前端错误上报链路完整（window error / unhandledrejection / ErrorBoundary
→ POST /api/errors → 管理台），但后端未处理异常此前只进 journald。
main.global_exception_handler 现将其写入 error_reports（kind='server-error'），
与管理台查看入口共用；进程内限额防止崩溃风暴刷爆表。
"""
import os
import tempfile

import pytest
from starlette.requests import Request


@pytest.fixture
def report_env(monkeypatch):
    """隔离的 error_reports 临时库：patch routers.errors.SessionLocal 指向临时库。"""
    import models as models_mod
    import routers.errors as errors_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    temp_engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    models_mod.ErrorReport.__table__.create(bind=temp_engine, checkfirst=True)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=temp_engine)

    monkeypatch.setattr(errors_mod, "SessionLocal", session_factory)
    errors_mod.reset_server_error_budget()

    yield session_factory

    errors_mod.reset_server_error_budget()
    temp_engine.dispose()
    for f in (path, path + "-wal", path + "-shm"):
        try:
            os.unlink(f)
        except (PermissionError, FileNotFoundError):
            pass


def _make_request(method: str = "GET", path: str = "/api/boom", headers: dict | None = None) -> Request:
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()],
        "scheme": "http",
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 12345),
    }
    return Request(scope)


def _capture_exc(message: str) -> Exception:
    """构造带 traceback 的异常（模拟真实调用栈）。"""
    try:
        raise ValueError(message)
    except ValueError as e:
        return e


def test_record_server_error_persists_row(report_env):
    """正常路径：kind/message/stack/page_url/user_agent 均落库，user_id 为空。"""
    import routers.errors as errors_mod
    from models import ErrorReport

    request = _make_request(
        method="POST",
        path="/api/sync/practice",
        headers={"user-agent": "pytest-UA"},
    )
    errors_mod.record_server_error(request, _capture_exc("database is locked"))

    db = report_env()
    try:
        rows = db.query(ErrorReport).all()
        assert len(rows) == 1
        row = rows[0]
        assert row.kind == "server-error"
        assert row.user_id is None
        assert "POST /api/sync/practice" in row.message
        assert "ValueError" in row.message and "database is locked" in row.message
        assert row.stack and "Traceback" in row.stack
        assert row.page_url is not None and "/api/sync/practice" in row.page_url
        assert row.user_agent == "pytest-UA"
    finally:
        db.close()


def test_record_server_error_truncates_long_fields(report_env):
    """字段截断与接口上限一致（message 500 / stack 4000 / page_url 500）。"""
    import routers.errors as errors_mod
    from models import ErrorReport

    long_path = "/api/" + "x" * 600
    errors_mod.record_server_error(_make_request(path=long_path), _capture_exc("y" * 800))

    db = report_env()
    try:
        row = db.query(ErrorReport).one()
        assert len(row.message) == 500
        assert row.stack is not None and len(row.stack) <= 4000
        assert row.page_url is not None and len(row.page_url) == 500
    finally:
        db.close()


def test_record_server_error_flood_cap(report_env):
    """崩溃风暴：每分钟上限之外的异常不再落库（仅保留 journald 日志）。"""
    import routers.errors as errors_mod
    from models import ErrorReport

    cap = errors_mod._SERVER_ERROR_MAX_PER_MINUTE
    for i in range(cap + 5):
        errors_mod.record_server_error(_make_request(path=f"/api/boom-{i}"), _capture_exc("x"))

    db = report_env()
    try:
        assert db.query(ErrorReport).count() == cap
    finally:
        db.close()


def test_record_server_error_never_raises_on_db_failure(monkeypatch):
    """落库失败必须静默（异常处理器内再抛会吞掉原始错误）。"""
    import routers.errors as errors_mod

    errors_mod.reset_server_error_budget()

    class _BrokenSession:
        def add(self, _row):
            raise RuntimeError("db down")

    monkeypatch.setattr(errors_mod, "SessionLocal", lambda: _BrokenSession())

    # 不应抛出
    errors_mod.record_server_error(_make_request(), _capture_exc("origin"))
    errors_mod.reset_server_error_budget()


def test_global_exception_handler_records_and_returns_500(monkeypatch):
    """接线验证：main 全局异常处理器调用落库，并返回 500（生产语义）。"""
    import main as main_mod
    import routers.errors as errors_mod
    from fastapi.testclient import TestClient
    from models import ErrorReport, SessionLocal

    def _boom():
        raise RuntimeError("integration boom")

    route_path = "/__test/boom"
    if not any(getattr(r, "path", None) == route_path for r in main_mod.app.routes):
        main_mod.app.add_api_route(route_path, _boom, methods=["GET"])

    # 生产语义：处理器正常返回 500 JSON（开发语义会 re-raise，响应不可断言）
    monkeypatch.setattr(main_mod, "_is_production", True)
    errors_mod.reset_server_error_budget()

    with TestClient(main_mod.app, raise_server_exceptions=False) as client:
        resp = client.get(route_path)
    assert resp.status_code == 500

    db = SessionLocal()
    try:
        row = (
            db.query(ErrorReport)
            .filter(ErrorReport.kind == "server-error")
            .order_by(ErrorReport.id.desc())
            .first()
        )
        assert row is not None
        assert "RuntimeError" in row.message and "integration boom" in row.message
        # 清理本测试产生的行（共享库，避免污染其它用例）
        db.query(ErrorReport).filter(ErrorReport.kind == "server-error").delete()
        db.commit()
    finally:
        db.close()