#!/bin/bash
# DayTrack 一键部署初始化脚本（在服务器上执行）
# 功能：
#   1. 从 .env.production 拆分出前端构建变量与双后端 .env，并设置 0600 权限
#   2. 替换 nginx 配置中的 api.yourdomain.com 占位符为真实域名
#   3. certbot 签发 Let's Encrypt 证书
# 用法: sudo bash deploy/setup.sh <your-domain> [--skip-cert]
# 示例: sudo bash deploy/setup.sh api.example.com

set -euo pipefail

DOMAIN="${1:-}"
SKIP_CERT=false
[ "${2:-}" = "--skip-cert" ] && SKIP_CERT=true

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_DIR/.env.production"

if [ -z "$DOMAIN" ]; then
    echo "用法: sudo bash $0 <your-domain> [--skip-cert]"
    exit 1
fi
if [ ! -f "$ENV_FILE" ]; then
    echo "✗ 未找到 $ENV_FILE。请先: cp deploy/.env.production.example .env.production 并填写真实值"
    exit 1
fi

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

echo "── 2/4 替换 nginx 配置域名占位符 ──"
sed -i "s/api\.yourdomain\.com/${DOMAIN}/g" "$REPO_DIR/deploy/nginx/daytrack.conf"
grep -c "$DOMAIN" "$REPO_DIR/deploy/nginx/daytrack.conf" >/dev/null && \
    echo "✓ nginx 配置已替换为 $DOMAIN"

echo "── 3/4 安装 nginx 配置并校验 ──"
sudo cp "$REPO_DIR/deploy/nginx/daytrack.conf" /etc/nginx/conf.d/daytrack.conf
sudo nginx -t

if [ "$SKIP_CERT" = true ]; then
    echo "── 跳过证书签发（--skip-cert）──"
else
    echo "── 4/4 certbot 签发证书 ──"
    sudo certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos \
        --register-unsafely-without-email 2>/dev/null || \
    sudo certbot certonly --standalone -d "$DOMAIN" --non-interactive --agree-tos \
        --register-unsafely-without-email
fi

sudo systemctl reload nginx
echo "✓ 部署初始化完成。后续步骤见 deploy/README.md（systemd 服务、前端构建、备份 cron）"
