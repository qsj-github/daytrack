#!/usr/bin/env python3
"""静态校验 Nginx location 的 proxy_pass 与 backend_main 路由表一致性。

背景：Nginx 嵌套 location 只继承指令（proxy_set_header / 超时 / limit_req 等），
不会继承父级的内容处理器 proxy_pass；子级缺少 proxy_pass 时请求会落到静态处理器
返回 404，而 `nginx -t` 与 `/health` 冒烟都发现不了。

本脚本逐个 location 检查：
1. 所有 /api* location 与 `location /` 必须显式声明 proxy_pass，且指向 backend_main；
2. /api* location 的精确路径/前缀必须能匹配 backend_main 的真实路由表；
3. backend_main 的每个 /api 路由都必须被某个 Nginx location 覆盖（防止前缀漂移）。

用法：
    python3 deploy/verify_nginx_api_locations.py
    python3 deploy/verify_nginx_api_locations.py --config deploy/nginx/daytrack.conf
    sudo nginx -T | python3 deploy/verify_nginx_api_locations.py --config -
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROUTER_PREFIX_RE = re.compile(r'APIRouter\s*\(\s*prefix\s*=\s*["\']([^"\']*)["\']')
ROUTE_DECORATOR_RE = re.compile(
    r'@router\.(?:get|post|put|delete|patch)\s*\(\s*["\']([^"\']*)["\']'
)
APP_ROUTE_RE = re.compile(
    r'@app\.(?:get|post|put|delete|patch)\s*\(\s*["\']([^"\']*)["\']'
)
LOCATION_RE = re.compile(r'^location\s+(.+?)\s*\{\s*$')
PROXY_PASS_RE = re.compile(r'^proxy_pass\s+([^;]+);')
EXPECTED_PROXY_RE = re.compile(r'^http://daytrack_main/?$')
EXPECTED_UPSTREAM = "127.0.0.1:3001"
STATIC_DIRECTIVE_RE = re.compile(r'^(alias|root)\s')


def strip_comment(line: str) -> str:
    """去掉行内 # 注释（忽略单双引号内的 #）。"""
    in_single = False
    in_double = False
    for i, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            return line[:i]
    return line


def count_braces_outside_quotes(line: str) -> tuple[int, int]:
    """统计单双引号外的 { / } 数量（避免 JSON 字符串内的花括号干扰块解析）。"""
    opens = closes = 0
    in_single = False
    in_double = False
    for ch in line:
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif not in_single and not in_double:
            if ch == "{":
                opens += 1
            elif ch == "}":
                closes += 1
    return opens, closes


def parse_locations(text: str) -> list[dict]:
    """按块栈解析 location 块，只收集该 location 自身层级的指令（不含子 location）。"""
    blocks: list[dict] = []
    stack: list[dict | None] = []
    for raw in text.splitlines():
        line = strip_comment(raw).strip()
        if not line:
            continue
        m = LOCATION_RE.match(line)
        if m:
            block = {"spec": m.group(1).strip(), "own": [], "line": line}
            blocks.append(block)
            stack.append(block)
            continue
        opens, closes = count_braces_outside_quotes(line)
        if opens > closes:
            # server / map / geo / http 等非 location 块，占位保持括号栈平衡
            stack.append(None)
            continue
        if closes > opens:
            for _ in range(closes - opens):
                if stack:
                    stack.pop()
            continue
        if stack and stack[-1] is not None:
            stack[-1]["own"].append(line)
    return blocks


def parse_location_spec(spec: str) -> tuple[str | None, str]:
    m = re.match(r'^(?:(=|\^~|~\*|~)\s+)?(\S+)$', spec)
    if not m:
        return None, spec
    return m.group(1) or "", m.group(2)


def join_route(prefix: str, path: str) -> str:
    if not prefix:
        return path or "/"
    if not path:
        return prefix.rstrip("/") or "/"
    if path.startswith("/"):
        return prefix.rstrip("/") + path
    return prefix.rstrip("/") + "/" + path


def load_backend_routes(routers_dir: Path, backend_main_dir: Path) -> set[str]:
    routes: set[str] = set()
    for path in sorted(routers_dir.glob("*.py")):
        text = path.read_text(encoding="utf-8")
        prefix_m = ROUTER_PREFIX_RE.search(text)
        prefix = prefix_m.group(1) if prefix_m else ""
        for route_path in ROUTE_DECORATOR_RE.findall(text):
            routes.add(join_route(prefix, route_path))
    main_py = backend_main_dir / "main.py"
    if main_py.exists():
        for route_path in APP_ROUTE_RE.findall(main_py.read_text(encoding="utf-8")):
            routes.add(route_path or "/")
    return routes


def match_routes(path: str, modifier: str, routes: set[str]) -> list[str]:
    if modifier == "=":
        return sorted(r for r in routes if r == path)
    return sorted(r for r in routes if r == path or r.startswith(path))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config",
        default=None,
        help="Nginx 配置路径；传 '-' 从 stdin 读取（例如 nginx -T 的输出）",
    )
    parser.add_argument("--routers-dir", default=None, help="backend_main/routers 目录")
    parser.add_argument("--backend-main", default=None, help="backend_main 目录")
    args = parser.parse_args()

    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent
    if args.config is None:
        config_path = script_dir / "nginx" / "daytrack.conf"
        config_text = config_path.read_text(encoding="utf-8")
        config_label = str(config_path)
    elif args.config == "-":
        config_text = sys.stdin.read()
        config_label = "<stdin>"
    else:
        config_path = Path(args.config)
        config_text = config_path.read_text(encoding="utf-8")
        config_label = str(config_path)

    routers_dir = (
        Path(args.routers_dir) if args.routers_dir else repo_root / "backend_main" / "routers"
    )
    backend_main_dir = (
        Path(args.backend_main) if args.backend_main else repo_root / "backend_main"
    )
    routes = load_backend_routes(routers_dir, backend_main_dir)
    api_routes = sorted(r for r in routes if r.startswith("/api"))

    blocks = parse_locations(config_text)
    failures: list[str] = []
    api_location_count = 0
    checked_proxy_count = 0

    print(f"config: {config_label}")
    print(f"backend_main routes: {len(routes)} (api: {len(api_routes)})")
    print(f"nginx locations: {len(blocks)}")
    print("-" * 100)

    for block in blocks:
        spec = block["spec"]
        modifier, path = parse_location_spec(spec)
        if modifier is None:
            failures.append(f"无法解析 location 头: {block['line']}")
            print(f"FAIL  location {spec} : 无法解析 location 头")
            continue
        if modifier in ("~", "~*"):
            if path.startswith("/api"):
                failures.append(f"不支持的 /api 正则 location: {spec}")
                print(f"FAIL  location {spec} : /api 正则 location 不受支持")
            else:
                print(f"SKIP  location {spec} (正则 location，非 /api)")
            continue

        own = block["own"]
        proxy = None
        for line in own:
            m = PROXY_PASS_RE.match(line)
            if m:
                proxy = m.group(1).strip()
                break
        is_static = any(STATIC_DIRECTIVE_RE.match(line) for line in own)
        is_api = path.startswith("/api")

        if spec.startswith("@"):
            print(f"SKIP  location {spec} (命名 location，由 429 JSON 检查单独校验)")
            continue

        if is_api:
            api_location_count += 1
            checked_proxy_count += 1
            if not proxy:
                failures.append(f"location {spec} 缺少 proxy_pass")
                print(f"FAIL  location {spec} : 缺少 proxy_pass（嵌套 location 不继承父级内容处理器）")
                continue
            if not EXPECTED_PROXY_RE.match(proxy):
                failures.append(f"location {spec} proxy_pass 目标异常: {proxy}")
                print(f"FAIL  location {spec} : proxy_pass={proxy}，期望 {EXPECTED_PROXY_RE.pattern}")
                continue
            matches = match_routes(path, modifier, routes)
            if not matches:
                failures.append(f"location {spec} 未匹配任何 backend_main 路由")
                print(f"FAIL  location {spec} : proxy_pass 存在，但前缀/路径未匹配 backend_main 路由")
                continue
            sample = ", ".join(matches[:4]) + (" ..." if len(matches) > 4 else "")
            print(f"PASS  location {spec} -> {proxy} -> routes[{len(matches)}]: {sample}")
        elif is_static:
            print(f"SKIP  location {spec} (静态 alias/root，无需 proxy_pass)")
        elif path == "/":
            checked_proxy_count += 1
            if not proxy:
                failures.append(f"location {spec} 缺少 proxy_pass")
                print(f"FAIL  location {spec} : 缺少 proxy_pass")
                continue
            if not EXPECTED_PROXY_RE.match(proxy):
                failures.append(f"location {spec} proxy_pass 目标异常: {proxy}")
                print(f"FAIL  location {spec} : proxy_pass={proxy}，期望 {EXPECTED_PROXY_RE.pattern}")
                continue
            print(f"PASS  location {spec} -> {proxy} (兜底代理)")
        else:
            if proxy:
                print(f"PASS  location {spec} -> {proxy} (非 /api location)")
            else:
                print(f"SKIP  location {spec} (非 /api 且非静态，不在本脚本断言范围)")

    print("-" * 100)
    uncovered = []
    for route in api_routes:
        covered = False
        for block in blocks:
            modifier, path = parse_location_spec(block["spec"])
            if modifier is None or modifier in ("~", "~*"):
                continue
            if modifier == "=":
                if route == path:
                    covered = True
                    break
            elif route == path or route.startswith(path):
                covered = True
                break
        if not covered:
            uncovered.append(route)
    if uncovered:
        failures.append(f"{len(uncovered)} 个 backend_main /api 路由未被 Nginx location 覆盖: {uncovered}")
        print(f"FAIL  route coverage: {len(api_routes) - len(uncovered)}/{len(api_routes)}; 未覆盖: {uncovered}")
    else:
        print(f"PASS  route coverage: {len(api_routes)}/{len(api_routes)} backend_main /api 路由均被 Nginx location 覆盖")

    # ---------- 六 zone 阈值（第三批口径）+ 429 JSON 映射检查 ----------
    print("-" * 100)
    clean_lines = [strip_comment(raw).strip() for raw in config_text.splitlines()]
    expected_rates = {
        "auth_limit": 300,
        "api_limit": 1200,
        "sync_limit": 2400,
        "ai_limit": 1200,
        "score_limit": 600,
        "report_limit": 300,
        "textbook_limit": 3000,
    }
    expected_bursts = {
        "auth_limit": 200,
        "api_limit": 320,
        "sync_limit": 480,
        "ai_limit": 240,
        "score_limit": 100,
        "report_limit": 100,
        "textbook_limit": 600,
    }
    zone_re = re.compile(
        r"^limit_req_zone\s+\S+\s+zone=([A-Za-z0-9_]+):\S+\s+rate=(\d+)(r/m|r/s)\s*;"
    )
    zones: dict[str, int] = {}
    for line in clean_lines:
        m = zone_re.match(line)
        if not m:
            continue
        name, rate_val, unit = m.group(1), int(m.group(2)), m.group(3)
        per_minute = rate_val if unit == "r/m" else rate_val * 60
        zones[name] = per_minute
        expected = expected_rates.get(name)
        if expected is not None and per_minute != expected:
            failures.append(f"zone {name} rate={per_minute}r/m，期望第三批值 {expected}r/m")
            print(f"FAIL  zone {name}: rate={rate_val}{unit} ({per_minute}r/m) != expected {expected}r/m")
        else:
            print(f"PASS  zone {name}: rate={rate_val}{unit} ({per_minute}r/m)")
    expected_zones = set(expected_rates)
    missing_zones = sorted(expected_zones - set(zones))
    if missing_zones:
        failures.append(f"缺少 limit_req_zone: {missing_zones}")
        print(f"FAIL  missing zones: {missing_zones}")
    used_zones = set(re.findall(r"limit_req\s+zone=([A-Za-z0-9_]+)", "\n".join(clean_lines)))
    uncovered_zones = sorted(expected_zones - used_zones)
    if uncovered_zones:
        failures.append(f"zone 未被任何 location 使用: {uncovered_zones}")
        print(f"FAIL  zones not used by any location: {uncovered_zones}")
    else:
        print(f"PASS  all {len(expected_zones)} zones are used by locations: {sorted(expected_zones)}")
    burst_re = re.compile(r"limit_req\s+zone=([A-Za-z0-9_]+)\s+burst=(\d+)")
    bursts_by_zone: dict[str, set[int]] = {}
    for line in clean_lines:
        m = burst_re.search(line)
        if m:
            bursts_by_zone.setdefault(m.group(1), set()).add(int(m.group(2)))
    for zone, expected_burst in expected_bursts.items():
        actual = bursts_by_zone.get(zone, set())
        if actual != {expected_burst}:
            failures.append(f"zone {zone} burst={sorted(actual)}，期望第三批值 {expected_burst}")
            print(f"FAIL  zone {zone}: bursts={sorted(actual)} != expected {expected_burst}")
        else:
            print(f"PASS  zone {zone}: bursts={sorted(actual)}")
    whitelist_refs = [
        l for l in clean_lines if "daytrack-whitelist" in l or "$rate_limit_key" in l or "rate_limit_whitelist" in l
    ]
    if whitelist_refs:
        failures.append("仍残留 IP 白名单机制引用（应已移除）")
        print(f"FAIL  whitelist mechanism still referenced: {whitelist_refs[:3]}")
    else:
        print("PASS  no geo/map IP whitelist mechanism left in config")

    # upstream 块与单机目标校验
    upstream_match = re.search(
        r"upstream\s+daytrack_main\s*\{([^}]*)\}", "\n".join(clean_lines), re.S
    )
    upstream_ok = bool(
        upstream_match
        and re.search(rf"server\s+{re.escape(EXPECTED_UPSTREAM)}\s*;", upstream_match.group(1))
    )
    if upstream_ok:
        print(f"PASS  upstream daytrack_main contains server {EXPECTED_UPSTREAM}")
    else:
        failures.append(f"缺少 upstream daytrack_main 或未包含 server {EXPECTED_UPSTREAM};")
        print(f"FAIL  upstream daytrack_main missing/incorrect (expected server {EXPECTED_UPSTREAM};)")

    # 教材目录独立限流校验
    textbook_block = next(
        (b for b in blocks if parse_location_spec(b["spec"])[1] == "/textbooks/"), None
    )
    if textbook_block is None:
        failures.append("缺少 location /textbooks/")
        print("FAIL  location /textbooks/ 缺失")
    elif any(l.startswith("limit_req zone=textbook_limit burst=600") for l in textbook_block["own"]):
        print("PASS  location /textbooks/ has limit_req zone=textbook_limit burst=600")
    else:
        failures.append("location /textbooks/ 缺少 limit_req zone=textbook_limit burst=600")
        print("FAIL  location /textbooks/ missing limit_req zone=textbook_limit burst=600")

    has_limit_status = any(line == "limit_req_status 429;" for line in clean_lines)
    if not has_limit_status:
        failures.append("缺少 limit_req_status 429;")
        print("FAIL  limit_req_status 429 缺失")
    else:
        print("PASS  limit_req_status 429")

    error_page_ok = any(
        re.match(r"^error_page\s+429\s*=\s*@rate_limited_json\s*;", line) for line in clean_lines
    )
    if not error_page_ok:
        failures.append("缺少 error_page 429 = @rate_limited_json;")
        print("FAIL  error_page 429 = @rate_limited_json 缺失")
    else:
        print("PASS  error_page 429 = @rate_limited_json")

    named = next((b for b in blocks if b["spec"].strip() == "@rate_limited_json"), None)
    if named is None:
        failures.append("缺少 location @rate_limited_json")
        print("FAIL  location @rate_limited_json 缺失")
    else:
        own = named["own"]
        checks = {
            "default_type application/json": any(l.startswith("default_type application/json") for l in own),
            "types {} clears inherited MIME mapping": any(l.replace(" ", "") == "types{}" for l in own),
            "return 429 JSON": any(
                l.startswith("return 429") and "{" in l and '"error"' in l and '"detail"' in l for l in own
            ),
            "Strict-Transport-Security": any(l.startswith("add_header Strict-Transport-Security") for l in own),
            "X-Frame-Options": any(l.startswith("add_header X-Frame-Options") for l in own),
            "X-Content-Type-Options": any(l.startswith("add_header X-Content-Type-Options") for l in own),
            "Referrer-Policy": any(l.startswith("add_header Referrer-Policy") for l in own),
            "Content-Security-Policy": any(l.startswith("add_header Content-Security-Policy") for l in own),
            "Access-Control-Allow-Origin": any(
                l.startswith("add_header Access-Control-Allow-Origin") and "$textbook_cors_origin" in l
                for l in own
            ),
            "Access-Control-Allow-Credentials": any(
                l.startswith("add_header Access-Control-Allow-Credentials") for l in own
            ),
            "Access-Control-Expose-Headers": any(
                l.startswith("add_header Access-Control-Expose-Headers") for l in own
            ),
            "Retry-After": any(l.startswith("add_header Retry-After") for l in own),
            "Vary: Origin": any(l.startswith("add_header Vary") and "Origin" in l for l in own),
        }
        for label, ok in checks.items():
            if ok:
                print(f"PASS  @rate_limited_json has {label}")
            else:
                failures.append(f"@rate_limited_json 缺少/不正确: {label}")
                print(f"FAIL  @rate_limited_json missing/incorrect: {label}")

    # 413 JSON 命名 location 校验
    error_page_413_ok = any(
        re.match(r"^error_page\s+413\s*=\s*@payload_too_large_json\s*;", line)
        for line in clean_lines
    )
    if error_page_413_ok:
        print("PASS  error_page 413 = @payload_too_large_json")
    else:
        failures.append("缺少 error_page 413 = @payload_too_large_json;")
        print("FAIL  error_page 413 = @payload_too_large_json 缺失")

    named_413 = next(
        (b for b in blocks if b["spec"].strip() == "@payload_too_large_json"), None
    )
    if named_413 is None:
        failures.append("缺少 location @payload_too_large_json")
        print("FAIL  location @payload_too_large_json 缺失")
    else:
        own = named_413["own"]
        checks_413 = {
            "default_type application/json": any(l.startswith("default_type application/json") for l in own),
            "types {} clears inherited MIME mapping": any(l.replace(" ", "") == "types{}" for l in own),
            "return 413 JSON": any(
                l.startswith("return 413") and "{" in l and '"error"' in l and '"detail"' in l for l in own
            ),
            "Strict-Transport-Security": any(l.startswith("add_header Strict-Transport-Security") for l in own),
            "X-Frame-Options": any(l.startswith("add_header X-Frame-Options") for l in own),
            "X-Content-Type-Options": any(l.startswith("add_header X-Content-Type-Options") for l in own),
            "Referrer-Policy": any(l.startswith("add_header Referrer-Policy") for l in own),
            "Content-Security-Policy": any(l.startswith("add_header Content-Security-Policy") for l in own),
            "Access-Control-Allow-Origin": any(
                l.startswith("add_header Access-Control-Allow-Origin") and "$textbook_cors_origin" in l
                for l in own
            ),
            "Access-Control-Allow-Credentials": any(
                l.startswith("add_header Access-Control-Allow-Credentials") for l in own
            ),
            "Access-Control-Expose-Headers": any(
                l.startswith("add_header Access-Control-Expose-Headers") for l in own
            ),
            "Vary: Origin": any(l.startswith("add_header Vary") and "Origin" in l for l in own),
        }
        for label, ok in checks_413.items():
            if ok:
                print(f"PASS  @payload_too_large_json has {label}")
            else:
                failures.append(f"@payload_too_large_json 缺少/不正确: {label}")
                print(f"FAIL  @payload_too_large_json missing/incorrect: {label}")

    print(
        f"SUMMARY: api_locations={api_location_count}, checked_proxy_locations={checked_proxy_count}, "
        f"zones={len(zones)}, failures={len(failures)}"
    )
    if failures:
        print("FAILURES:")
        for item in failures:
            print(f"  - {item}")
        return 1
    print("ALL NGINX API LOCATION CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
