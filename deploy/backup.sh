#!/bin/bash
# DayTrack 数据库自动备份脚本
# 用法：添加到 crontab: 0 3 * * * /opt/daytrack/deploy/backup.sh
# 或手动执行：bash backup.sh

set -euo pipefail

# 配置
BACKUP_DIR="/opt/daytrack/backups"
MAIN_DB="/opt/daytrack/backend_main/daytrack.db"
RAG_DATA_DIR="/opt/daytrack/backend_rag/data"
RETENTION_DAYS=7
DATE=$(date +%Y%m%d_%H%M%S)

# 创建备份目录
mkdir -p "$BACKUP_DIR"

echo "[$(date)] Starting DayTrack backup..."

# 1. SQLite 热备份（使用 .backup 命令，不锁库）
if [ -f "$MAIN_DB" ]; then
    echo "  Backing up SQLite database..."
    sqlite3 "$MAIN_DB" ".backup '$BACKUP_DIR/daytrack_main_${DATE}.db'"
    echo "  ✓ Main DB backed up: daytrack_main_${DATE}.db"
else
    echo "  ⚠ Main DB not found at $MAIN_DB, skipping"
fi

# 2. ChromaDB 数据目录打包备份
if [ -d "$RAG_DATA_DIR" ]; then
    echo "  Backing up ChromaDB data..."
    tar czf "$BACKUP_DIR/chromadb_${DATE}.tar.gz" -C "$(dirname "$RAG_DATA_DIR")" "$(basename "$RAG_DATA_DIR")"
    echo "  ✓ ChromaDB backed up: chromadb_${DATE}.tar.gz"
else
    echo "  ⚠ RAG data dir not found at $RAG_DATA_DIR, skipping"
fi

# 3. 清理过期备份
echo "  Cleaning up backups older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -name "daytrack_main_*.db" -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -name "chromadb_*.tar.gz" -mtime +$RETENTION_DAYS -delete

echo "[$(date)] Backup completed. Files in $BACKUP_DIR:"
ls -lh "$BACKUP_DIR" | tail -n +2
