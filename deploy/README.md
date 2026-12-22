# DayTrack 部署指南

## 架构

```
用户 ──HTTP──> Nginx:80 (服务器对外) ──> uvicorn:3001 (主后端)
                                          │
                                          └──httpx──> uvicorn:8000 (RAG 后端, 仅内网)

前端 dist ──> BytePlus Edge Pages (CDN)
```

## 部署步骤

### 1. 服务器准备

```bash
# 安装依赖
sudo apt update
sudo apt install python3 python3-venv nginx sqlite3

# 创建用户和目录
sudo useradd -r -s /bin/false -d /opt/daytrack daytrack
sudo mkdir -p /opt/daytrack/{backend_main,backend_rag,backups}
sudo chown -R daytrack:daytrack /opt/daytrack
```

### 2. 上传代码

```bash
# 从本地上传（在项目根目录执行）
scp -r backend_main/ user@server:/opt/daytrack/
scp -r backend_rag/ user@server:/opt/daytrack/
scp -r deploy/ user@server:/opt/daytrack/

# ChromaDB 数据（78MB，必须上传）
scp -r backend_rag/data/ user@server:/opt/daytrack/backend_rag/data/
```

### 3. 安装 Python 依赖

```bash
ssh user@server
cd /opt/daytrack/backend_main
sudo -u daytrack python3 -m venv .venv
sudo -u daytrack .venv/bin/pip install -r requirements.txt

cd /opt/daytrack/backend_rag
sudo -u daytrack python3 -m venv .venv
sudo -u daytrack .venv/bin/pip install -r requirements.txt
```

### 4. 配置环境变量

> **推荐**：步骤 4 + 6（env 拆分、域名替换、certbot 签证书）可由一键脚本完成：
>
> ```bash
> sudo bash deploy/setup.sh <your-domain>
> ```
>
> 脚本会从 `.env.production` 按 SECTION 标记拆分出双后端 `.env`、设置 0600 权限、
> 替换 nginx 域名占位符并校验。以下为手动流程。

```bash
# 生成密钥
openssl rand -hex 32  # 用于 SECRET_KEY
openssl rand -hex 32  # 用于 RAG_API_KEY

# 主后端
sudo -u daytrack nano /opt/daytrack/backend_main/.env
# 参考 deploy/.env.production.example（backend_main 段），填入实际值

# RAG 后端
sudo -u daytrack nano /opt/daytrack/backend_rag/.env
# 参考同上（backend_rag 段），RAG_API_KEY 必须与主后端一致

# 所有 .env 权限收紧为 600
sudo chmod 600 /opt/daytrack/backend_main/.env /opt/daytrack/backend_rag/.env
```

### 5. 配置 systemd 服务

```bash
sudo cp /opt/daytrack/deploy/systemd/daytrack-main.service /etc/systemd/system/
sudo cp /opt/daytrack/deploy/systemd/daytrack-rag.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now daytrack-main daytrack-rag
sudo systemctl status daytrack-main daytrack-rag
```

### 6. 配置 Nginx

```bash
# 先将配置中的 api.yourdomain.com 全部替换为实际域名（共 5 处：
# 默认 server 块证书路径 ×2、80 跳转 server_name、443 server_name、证书路径 ×2）
# （setup.sh 会自动完成替换；手动时执行下一行）
sudo sed -i 's/api.yourdomain.com/api.你的实际域名/g' /opt/daytrack/deploy/nginx/daytrack.conf
sudo cp /opt/daytrack/deploy/nginx/daytrack.conf /etc/nginx/conf.d/
sudo nginx -t
sudo systemctl reload nginx
```

### 7. 配置日志轮转

```bash
sudo cp /opt/daytrack/deploy/logrotate.d/daytrack /etc/logrotate.d/

# journald 日志大小限制
sudo nano /etc/systemd/journald.conf
# 设置：SystemMaxUse=500M
sudo systemctl restart systemd-journald
```

### 8. 配置数据库备份

详见下方「数据库自动备份」章节。部署完成后执行：

```bash
chmod +x /opt/daytrack/deploy/backup.sh
bash /opt/daytrack/deploy/backup.sh  # 手动测试一次
# 添加定时任务（每天 3:00 备份）
sudo crontab -e
# 添加：0 3 * * * /opt/daytrack/deploy/backup.sh >> /var/log/daytrack-backup.log 2>&1
```

### 9. 验证

```bash
# 健康检查
curl http://localhost/health          # 通过 Nginx
curl http://localhost:3001/health     # 直连主后端
curl http://localhost:8000/health     # 直连 RAG 后端

# 查看日志
sudo journalctl -u daytrack-main -f
sudo journalctl -u daytrack-rag -f
```

### 10. 构建并部署前端

```bash
# 本地构建（替换为你的 API 域名）
# 注意：生产环境强制 HTTPS（src/services/authStorage.ts 校验），
# http:// 地址会在前端启动时直接抛错，IP 直连不可用
VITE_API_URL=https://api.yourdomain.com npm run build

# dist/ 目录上传到 BytePlus Edge Pages
# 配置自定义域名（后续有域名时绑定）
```

### 11. 教材 PDF（可选功能）

教材学习页依赖 4 本王道教材 PDF（仓库不分发，文件名见 `public/data/textbooks/README.md`）。
`public/pdfjs-viewer/`（PDF.js 阅读器，同样被 gitignore）需手动复制进 `dist/` 一并上传 CDN。

服务器托管方式（nginx 已预留 `/textbooks/` location）：

```bash
# 上传 PDF 到服务器
sudo mkdir -p /var/www/daytrack/textbooks
sudo cp 数据结构.pdf 操作系统.pdf 计算机组成原理.pdf 计算机网络.pdf /var/www/daytrack/textbooks/

# 构建前端时指定教材基地址
VITE_API_URL=https://api.yourdomain.com VITE_PDF_BASE_URL=https://api.yourdomain.com/textbooks npm run build
```

不部署教材 PDF 不影响其余功能：教材页会显示放置指引而非报错。

## 首次上线注意（有域名 + ICP 已过）

1. 域名 DNS 指向服务器 IP
2. `sudo certbot --nginx -d api.yourdomain.com`（自动加 HTTPS）
3. 重新构建前端：`VITE_API_URL=https://api.yourdomain.com npm run build`
4. 更新后端 `.env` 的 `CORS_ORIGINS=https://app.yourdomain.com`
5. RAG 后端 `.env` 配置 `EMBEDDING_BACKEND=local` + `HF_ENDPOINT=https://hf-mirror.com`
   （国内服务器不配镜像，首次启动下载 bge 模型 95MB 会极慢/失败）
6. **首次启动预热**：daytrack-rag 启动时同步下载并初始化本地 embedding 模型
   （约 1-3 分钟），期间 RAG 相关接口短暂 502 属预期；
   `journalctl -u daytrack-rag` 看到「本地 embedding 模型预热完成」即就绪

## 常见问题

### Q: 4G 3M 带宽够用吗？

A: 够用。RAG 流式响应 300 字以内 ≈ 1KB/次，3M 带宽可同时支持 \~380 并发流。

### Q: ChromaDB 需要单独部署吗？

A: 不需要。当前是嵌入式 PersistentClient，直接读写本地文件，无需 server 进程。

### Q: 数据库需要迁移到 PostgreSQL 吗？

A: 当前 SQLite 足够（60KB 数据）。日活超过 1000+ 后考虑迁移。

### Q: 如何更新代码？

```bash
# 拉取最新代码
cd /opt/daytrack && git pull

# 重启服务
sudo systemctl restart daytrack-main daytrack-rag
```

## 数据库自动备份

### 部署步骤

1. 复制备份脚本：

   ```bash
   sudo cp deploy/backup.sh /opt/daytrack/deploy/backup.sh
   sudo chmod +x /opt/daytrack/deploy/backup.sh
   ```

2. 配置 cron 定时任务（每天凌晨3点执行）：

   ```bash
   sudo crontab -e
   # 添加以下行：
   0 3 * * * /opt/daytrack/deploy/backup.sh >> /var/log/daytrack-backup.log 2>&1
   ```

3. 手动测试备份：

   ```bash
   bash /opt/daytrack/deploy/backup.sh
   ```

4. 备份保留策略（100 人档基线）：
   - **本地保留 7 天**：`backup.sh` 已设置 `RETENTION_DAYS=7`，每日 03:00 备份后自动清理 7 天前的 `daytrack_main_*.db.gz` 与 `chromadb_*.tar.gz`；无需额外配置。
   - **异地保留 30 天**：在 `backup.sh` 顶部取消注释 `RCLONE_REMOTE` 并配置 rclone remote（阿里云 OSS / 腾讯 COS / S3 均可），每日备份完成后自动同步到对象存储：
     ```bash
     rclone config   # 配置一次 remote，如: oss:daytrack-backups
     # 编辑 backup.sh: RCLONE_REMOTE="oss:daytrack-backups"
     ```
     异地 30 天保留由对象存储侧生命周期规则实现（推荐：对 `daytrack_main_*.db.gz` / `chromadb_*.tar.gz` 配置 30 天过期删除），或在每日备份后执行一次远端清理：
     ```bash
     # 示例：删除远端 30 天前的备份文件（按实际 remote/bucket 路径调整）
     rclone delete "oss:daytrack-backups" --min-age 30d \
       --include "daytrack_main_*.db.gz" --include "chromadb_*.tar.gz"
     ```
     这样本地保留 7 天（快速恢复）、异地保留 30 天（防本机磁盘/机房故障），RPO ≤24 小时、RTO 目标 <1 小时。

5. 备份失败告警（可选）：在 `backup.sh` 顶部取消注释 `ALERT_WEBHOOK`，填入企业微信/钉钉/飞书机器人 Webhook 地址，备份失败时会 POST 文本告警

### 恢复演练

首次上线后及此后每季度至少演练一次（备份不可恢复 = 没有备份）：

```bash
# 1. 在测试目录解压最近一次备份（不要直接覆盖生产库）
LATEST=$(ls -t /opt/daytrack/backups/daytrack_main_*.db.gz | head -1)
gunzip -kc "$LATEST" > /tmp/restore_test.db

# 2. 完整性校验
sqlite3 /tmp/restore_test.db "PRAGMA integrity_check;"   # 必须输出 ok

# 3. 抽查关键数据可读（用户数、练习记录数）
sqlite3 /tmp/restore_test.db "SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM practice_records;"

# 4. ChromaDB 备份同理抽查
tar tzf /opt/daytrack/backups/chromadb_$(date +%Y%m%d)_*.tar.gz | head

# 5. （完整演练）在备用端口用恢复库起一个临时 uvicorn，验证 /health 与登录
rm /tmp/restore_test.db
```

真正的全量恢复流程见下方「应急回滚 → 数据库恢复」，演练时在测试机执行同样步骤。

### 上线前 Checklist

- [ ] `.env` 双后端均已填写且为 0600 权限，无 `<占位符>` 残留
- [ ] `VITE_API_URL` 为 HTTPS（前端构建会强制校验，http 会启动抛错）
- [ ] nginx 域名占位符已全部替换（`grep -c yourdomain deploy/nginx/daytrack.conf` 应为 0）
- [ ] certbot 证书就位且自动续期正常（`certbot renew --dry-run`）
- [ ] `curl https://<domain>/health` 三层（nginx/3001/8000）均 healthy
- [ ] 跨站登录验证：CDN 前端域名下登录 → Cookie 带 `Secure; SameSite=None` 且后续请求携带
- [ ] embedding 模型已预热（首次启动下载 + 加载约 1-3 分钟，期间 RAG 请求 502 属预期；`curl localhost:8000/health` 由 502 转 200 即就绪）
- [ ] 备份手动跑一次成功，并完成一轮恢复演练
- [ ] 监控就位：Uptime Kuma/UptimeRobot 指向 `/health`，告警可触达
- [ ] `journalctl -u daytrack-main -u daytrack-rag` 无 ERROR 刷屏

### 备份保留策略

- 默认保留最近 7 天的备份

- 可通过修改 `backup.sh` 中的 `RETENTION_DAYS` 调整

## 监控告警配置

### 1. 服务可用性监控

- 监控端点：`https://api.yourdomain.com/health`

- 预期响应：`{"status": "healthy"}`

- 告警条件：HTTP状态码非200 或响应时间>5s

- 推荐工具：UptimeRobot（免费）、Uptime Kuma（自建）

### 2. 服务器资源监控

- 监控指标：CPU使用率、内存使用率、磁盘使用率、网络带宽

- 告警阈值：CPU>80%、内存>80%、磁盘>90%

- 推荐工具：云服务商自带监控 + 告警短信/邮件

### 3. 服务状态检查

```bash
# 检查服务状态
systemctl status daytrack-main
systemctl status daytrack-rag

# 查看最近日志
journalctl -u daytrack-main --since "1 hour ago"
journalctl -u daytrack-rag --since "1 hour ago"

# 检查磁盘空间
df -h

# 检查数据库大小
ls -lh /opt/daytrack/backend_main/daytrack.db
```

### 4. 应急回滚

1. 前端：CDN（BytePlus Edge Pages）保留历史版本，可一键回滚
2. 后端：

   ```bash
   systemctl stop daytrack-main
   # 回滚代码到上一版本
   cd /opt/daytrack/backend_main
   git checkout <previous-commit>
   systemctl start daytrack-main
   ```
3. 数据库恢复：

   ```bash
   systemctl stop daytrack-main
   # 恢复（备份为 .db.gz 时先 gunzip）
   gunzip -kc /opt/daytrack/backups/daytrack_main_YYYYMMDD_HHMMSS.db.gz > /opt/daytrack/backend_main/daytrack.db
   sqlite3 /opt/daytrack/backend_main/daytrack.db "PRAGMA integrity_check;"  # 确认 ok
   chown daytrack:daytrack /opt/daytrack/backend_main/daytrack.db
   systemctl start daytrack-main
   ```

