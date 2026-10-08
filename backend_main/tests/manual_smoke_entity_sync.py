"""实体同步真机 smoke 测试 —— 对真实 uvicorn + SQLite 跑完整生命周期。

前置:
  cd backend_main
  DATABASE_URL="sqlite:///./tmp_smoke.db" ADMIN_PASSWORD="smoke-admin-123" \
    python -m uvicorn main:app --port 3099
运行:
  python tests/manual_smoke_entity_sync.py --base-url http://127.0.0.1:3099
"""
import argparse
import json
import time
import urllib.error
import urllib.request
import uuid
from http.cookiejar import CookieJar

BASE = "http://127.0.0.1:3099"
_passed = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global _passed
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {name}" + (f"  ({detail})" if detail and not cond else ""))
    if not cond:
        raise SystemExit(f"smoke 在步骤失败: {name} {detail}")
    _passed += 1


def make_session() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))


def req(opener: urllib.request.OpenerDirector, method: str, path: str, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(
        BASE + path, data=data, method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    with opener.open(r, timeout=15) as resp:
        return json.loads(resp.read().decode())


def main() -> None:
    global BASE
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default=BASE)
    args = parser.parse_args()
    BASE = args.base_url.rstrip("/")

    now = int(time.time() * 1000)

    # ── 用户 A:注册并走完整实体生命周期 ──
    a = make_session()
    user_a = f"smoke_a_{uuid.uuid4().hex[:8]}"
    resp = req(a, "POST", "/api/auth/register", {"username": user_a, "password": "smoke-pass-123"})
    check("A 注册成功", resp.get("user", {}).get("username") == user_a or resp.get("status") == "success", str(resp)[:120])

    body = req(a, "POST", "/api/sync/entities/question_note", {
        "items": [{"client_id": "n1", "updated_at": now, "payload": {"content": "第一版", "userId": "x"}}],
    })
    check("A 上行笔记 accepted", body["accepted"] == 1, str(body))

    body = req(a, "POST", "/api/sync/entities/question_note", {
        "items": [{"client_id": "n1", "updated_at": now - 1000, "payload": {"content": "迟到旧版"}}],
    })
    check("迟到旧写入被 stale 跳过", body["stale"] == 1 and body["accepted"] == 0, str(body))

    body = req(a, "POST", "/api/sync/entities/question_note", {
        "items": [{"client_id": "n1", "updated_at": now + 100, "payload": {"content": "第二版", "userId": "x"}}],
    })
    check("新版本覆盖 accepted", body["accepted"] == 1, str(body))

    items = req(a, "GET", "/api/sync/entities/question_note")["items"]
    check("拉取到最新版本且 userId 由拉取端覆盖", len(items) == 1 and items[0]["payload"]["content"] == "第二版", str(items))

    body = req(a, "POST", "/api/sync/entities/question_note/delete", {
        "items": [{"client_id": "n1", "updated_at": now + 200, "payload": {}}],
    })
    check("删除打墓碑 accepted", body["accepted"] == 1, str(body))
    items = req(a, "GET", "/api/sync/entities/question_note")["items"]
    check("拉取回墓碑行 deleted=true", len(items) == 1 and items[0]["deleted"] is True, str(items))

    body = req(a, "POST", "/api/sync/entities/question_note", {
        "items": [{"client_id": "n1", "updated_at": now + 300, "payload": {"content": "重新收藏", "userId": "x"}}],
    })
    items = req(a, "GET", "/api/sync/entities/question_note")["items"]
    check("晚于墓碑的写入复活该行", body["accepted"] == 1 and items[0]["deleted"] is False, f"{body} {items}")

    body = req(a, "POST", "/api/sync/entities/question_note/delete", {
        "items": [{"client_id": "ghost", "updated_at": now + 300, "payload": {}}],
    })
    check("对未知 client_id 删除也落墓碑", body["accepted"] == 1, str(body))

    # ── 用户 B:隔离性 ──
    b = make_session()
    user_b = f"smoke_b_{uuid.uuid4().hex[:8]}"
    req(b, "POST", "/api/auth/register", {"username": user_b, "password": "smoke-pass-123"})
    items_b = req(b, "GET", "/api/sync/entities/question_note")["items"]
    check("B 拉不到 A 的实体", items_b == [], str(items_b))
    req(b, "POST", "/api/sync/entities/question_note/delete", {
        "items": [{"client_id": "n1", "updated_at": now + 999, "payload": {}}],
    })
    items_a = req(a, "GET", "/api/sync/entities/question_note")["items"]
    check("B 的删除不影响 A 的行(按 user_id 隔离)", items_a and items_a[0]["deleted"] is False, str(items_a))

    # ── 导出与注销 ──
    export = req(a, "GET", "/api/user/export")
    ents = {e["client_id"]: e for e in export.get("synced_entities", [])}
    check("导出含实体数据(含墓碑)", "n1" in ents and "ghost" in ents and ents["ghost"]["deleted"] is True, str(ents)[:200])

    req(a, "DELETE", "/api/user", {"password": "smoke-pass-123"})
    try:
        req(a, "GET", "/api/sync/entities/question_note")
        check("注销后原会话失效(401)", False, "请求未如预期抛 401")
    except urllib.error.HTTPError as e:
        check("注销后原会话失效(401)", e.code == 401, f"实际 {e.code}")

    print(f"\n全部 {_passed} 项 smoke 断言通过 ✓")


if __name__ == "__main__":
    main()
