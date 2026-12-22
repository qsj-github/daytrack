#!/bin/bash
# DayTrack 一键部署初始化脚本（在服务器上执行）
# 功能：
#   1. 从 .env.production 拆分出前端构建变量与双后端 .env，并设置 0600 权限
#   2. 渲染 nginx 配置（替换后端域名 / 前端 Origin 占位符），证书就绪后安装并校验
#   3. certbot 签发 Let's Encrypt 证书
# 用法: sudo bash deploy/setup.sh <api-domain> [--app-origin https://app.example.com] [--skip-cert]
# 示例: sudo CERTBOT_EMAIL=ops@example.com bash deploy/setup.sh api.example.com
#
# 占位符说明（部署前必须替换）：
#   - <api-domain>：后端 API 域名，对应 nginx 中的 api.yourdomain.com
#   - 前端 Origin：默认取 .env.production 的 CORS_ORIGINS 首个值，
#     或通过 --app-origin 指定，用于替换 nginx 中的 https://app.yourdomain.com
#   - CERTBOT_EMAIL：证书到期提醒邮箱；未设置时使用占位符 admin@yourdomain.com，
#     并以 --register-unsafely-without-email 注册（不推荐用于正式上线）

set -euo pipefail

DOMAIN="${1:-}"
if [ $# -gt 0 ]; then
    shift
fi
SKIP_CERT=false
APP_ORIGIN="${APP_ORIGIN:-}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-admin@yourdomain.com}"

while [ $# -gt 0 ]; do
    case "$1" in
        --skip-cert)
            SKIP_CERT=true
            ;;
        --app-origin)
            [ $# -ge 2 ] || { echo "✗ --app-origin 需要参数，例如 https://app.example.com"; exit 1; }
            APP_ORIGIN="$2"
            shift
            ;;
        *)
            echo "✗ 未知参数: $1"
            echo "用法: sudo bash $0 <api-domain> [--app-origin https://app.example.com] [--skip-cert]"
            exit 1
            ;;
    esac
    shift
done

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_DIR/.env.production"

if [ -z "$DOMAIN" ]; then
    echo "用法: sudo bash $0 <api-domain> [--app-origin https://app.example.com] [--skip-cert]"
    exit 1
fi
if ! [[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || [[ "$DOMAIN" == *..* ]]; then
    echo "✗ 非法域名: $DOMAIN"
    exit 1
fi
if [ ! -f "$ENV_FILE" ]; then
    echo "✗ 未找到 $ENV_FILE。请先: cp deploy/.env.production.example .env.production 并填写真实值"
    exit 1
fi

# 前端 Origin 缺省从 .env.production 的 CORS_ORIGINS 取首个值
if [ -z "$APP_ORIGIN" ]; then
    APP_ORIGIN="$(grep -E '^CORS_ORIGINS=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | cut -d, -f1 | tr -d '[:space:]' || true)"
fi
APP_ORIGIN="${APP_ORIGIN%/}"
case "$APP_ORIGIN" in
    *"your-domain"*|*"yourdomain"*|*"<"*)
        echo "✗ 前端 Origin 仍为占位符或为空: '$APP_ORIGIN'"
        echo "  请填写 .env.production 的 CORS_ORIGINS，或传入 --app-origin https://实际前端域名"
        exit 1
        ;;
esac
if ! [[ "$APP_ORIGIN" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$ ]]; then
    echo "✗ 非法前端 Origin: $APP_ORIGIN（必须是 https://host[:port]，不能带路径）"
    exit 1
fi
APP_ORIGIN_HOST="${APP_ORIGIN#https://}"

echo "── 1/4 拆分后端 .env 并设置权限 ──"
MAIN_ENV_DIR=/opt/daytrack/backend_main
RAG_ENV_DIR=/opt/daytrack/backend_rag
mkdir -p "$MAIN_ENV_DIR" "$RAG_ENV_DIR"

# 提取指定段落（行首 ═ 标记的分节）内未注释的 KEY=VALUE 行
extract_section() {
    local section="$1"
    awk -v sec="$section" '
        /SECTION:/ { insec = ($0 ~ "SECTION: " sec "($| |（| →)"); next }
        insec && /^[A-Z_]+=/ { print }
    ' "$ENV_FILE"
}

extract_section "backend_main" > "$MAIN_ENV_DIR/.env"
extract_section "backend_rag" > "$RAG_ENV_DIR/.env"

# 校验关键变量已填写（不含 < > 占位符）
for f in "$MAIN_ENV_DIR/.env" "$RAG_ENV_DIR/.env"; do
    if grep -qE '^SECRET_KEY=<|^ADMIN_PASSWORD=<|^RAG_API_KEY=<|^ZHIPU_API_KEY=<|^LLM_API_KEY=<' "$f" 2>/dev/null; then
        echo "✗ $f 中仍存在 <占位符>，请先在 .env.production 中填写真实值"
        exit 1
    fi
done
chmod 600 "$MAIN_ENV_DIR/.env" "$RAG_ENV_DIR/.env"
echo "✓ 已生成 $MAIN_ENV_DIR/.env 与 $RAG_ENV_DIR/.env（权限 600）"

echo "── 2/4 渲染 nginx 配置（不修改仓库源文件）──"
NGINX_SRC="$REPO_DIR/deploy/nginx/daytrack.conf"
NGINX_TMP="$(mktemp)"
trap 'rm -f "$NGINX_TMP"' EXIT
sed -e "s/api\.yourdomain\.com/${DOMAIN}/g" \
    -e "s/app\.yourdomain\.com/${APP_ORIGIN_HOST}/g" \
    "$NGINX_SRC" > "$NGINX_TMP"
if grep -qE 'api\.yourdomain\.com|app\.yourdomain\.com' "$NGINX_TMP"; then
    echo "✗ nginx 配置中仍残留 yourdomain 占位符"
    exit 1
fi
echo "✓ 已渲染 API 域名 $DOMAIN，教材 PDF CORS 白名单 Origin: $APP_ORIGIN"

if [ "$SKIP_CERT" = true ]; then
    echo "── 3/4 跳过证书签发（--skip-cert）──"
    for cert in "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" "/etc/letsencrypt/live/${DOMAIN}/privkey.pem"; do
        if [ ! -r "$cert" ]; then
            echo "✗ --skip-cert 但未找到可读证书: $cert"
            exit 1
        fi
    done
else
    echo "── 3/4 certbot 签发证书 ──"
    if [ "$CERTBOT_EMAIL" = "admin@yourdomain.com" ]; then
        echo "⚠ CERTBOT_EMAIL 未设置或仍为占位符，使用 --register-unsafely-without-email（不推荐）"
        CERTBOT_EMAIL_ARGS=(--register-unsafely-without-email)
    else
        CERTBOT_EMAIL_ARGS=(--email "$CERTBOT_EMAIL")
    fi
    sudo certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos \
        "${CERTBOT_EMAIL_ARGS[@]}" 2>/dev/null || \
    sudo certbot certonly --standalone -d "$DOMAIN" --non-interactive --agree-tos \
        "${CERTBOT_EMAIL_ARGS[@]}"
fi

echo "── 4/4 安装 nginx 配置并校验 ──"
sudo install -m 0644 "$NGINX_TMP" /etc/nginx/conf.d/daytrack.conf
sudo nginx -t
sudo systemctl reload nginx
echo "✓ 部署初始化完成。后续步骤见 deploy/README.md（systemd 服务、前端构建、备份 cron）"
