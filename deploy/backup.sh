#!/bin/bash
# DayTrack 数据库自动备份脚本
# 用法：添加到 crontab: 0 3 * * * /opt/daytrack/deploy/backup.sh >> /var/log/daytrack-backup.log 2>&1
# 或手动执行：bash backup.sh

set -uo pipefail

# 配置
BACKUP_DIR="/opt/daytrack/backups"
MAIN_DB="/opt/daytrack/backend_main/daytrack.db"
RAG_DATA_DIR="/opt/daytrack/backend_rag/data"
RETENTION_DAYS=7
DATE=$(date +%Y%m%d_%H%M%S)
LOG_PREFIX="[$(date '+%Y-%m-%d %H:%M:%S')]"
BACKUP_OK=true

# 清理过期备份的函数（trap 保证始终执行，即使脚本中途失败）
cleanup_old_backups() {
    if [ -d "$BACKUP_DIR" ]; then
        echo "$LOG_PREFIX   Cleaning up backups older than $RETENTION_DAYS days..."
        DELETED_COUNT=$(find "$BACKUP_DIR" \( -name "daytrack_main_*.db.gz" -o -name "chromadb_*.tar.gz" \) -mtime +$RETENTION_DAYS -print -delete 2>>"$BACKUP_DIR/backup_errors.log" | wc -l)
        echo "$LOG_PREFIX   Cleaned up $DELETED_COUNT expired backup(s)"
    fi
}
trap cleanup_old_backups EXIT

# 创建备份目录
mkdir -p "$BACKUP_DIR"

echo "$LOG_PREFIX Starting DayTrack backup..."

# 1. SQLite 热备份（使用 .backup 命令，不锁库）
if [ -f "$MAIN_DB" ]; then
    echo "$LOG_PREFIX   Backing up SQLite database..."
    if sqlite3 "$MAIN_DB" ".backup '$BACKUP_DIR/daytrack_main_${DATE}.db'" 2>>"$BACKUP_DIR/backup_errors.log"; then
        # 校验备份完整性
        if sqlite3 "$BACKUP_DIR/daytrack_main_${DATE}.db" "PRAGMA integrity_check;" 2>/dev/null | grep -qx "ok"; then
            if gzip -f "$BACKUP_DIR/daytrack_main_${DATE}.db"; then
                echo "$LOG_PREFIX   ✓ Main DB backed up: daytrack_main_${DATE}.db.gz"
            else
                echo "$LOG_PREFIX   ✗ gzip failed (disk full?), keeping uncompressed backup"
                rm -f "$BACKUP_DIR/daytrack_main_${DATE}.db.gz"
                BACKUP_OK=false
            fi
        else
            echo "$LOG_PREFIX   ✗ Main DB backup integrity check FAILED, removing corrupted backup"
            rm -f "$BACKUP_DIR/daytrack_main_${DATE}.db"
            BACKUP_OK=false
        fi
    else
        echo "$LOG_PREFIX   ✗ Main DB backup FAILED"
        BACKUP_OK=false
    fi
else
    echo "$LOG_PREFIX   ⚠ Main DB not found at $MAIN_DB, skipping"
fi

# 2. ChromaDB 数据目录打包备份
if [ -d "$RAG_DATA_DIR" ]; then
    echo "$LOG_PREFIX   Backing up ChromaDB data..."
    if tar czf "$BACKUP_DIR/chromadb_${DATE}.tar.gz" -C "$(dirname "$RAG_DATA_DIR")" "$(basename "$RAG_DATA_DIR")" 2>>"$BACKUP_DIR/backup_errors.log"; then
        echo "$LOG_PREFIX   ✓ ChromaDB backed up: chromadb_${DATE}.tar.gz"
    else
        echo "$LOG_PREFIX   ✗ ChromaDB backup FAILED"
        rm -f "$BACKUP_DIR/chromadb_${DATE}.tar.gz"
        BACKUP_OK=false
    fi
else
    echo "$LOG_PREFIX   ⚠ RAG data dir not found at $RAG_DATA_DIR, skipping"
fi

# 3. 清理由 trap 自动执行（见文件头部 cleanup_old_backups + trap）

echo "$LOG_PREFIX Files in $BACKUP_DIR:"
ls -lh "$BACKUP_DIR" 2>/dev/null | grep -v "backup_errors.log" | tail -n +2 || true

if [ "$BACKUP_OK" = true ]; then
    echo "$LOG_PREFIX ✓ Backup completed successfully"
    exit 0
else
    echo "$LOG_PREFIX ⚠ Backup completed with errors, check $BACKUP_DIR/backup_errors.log" >&2
    exit 1
fi
