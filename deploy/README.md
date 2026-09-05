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

```bash
# 生成密钥
openssl rand -hex 32  # 用于 SECRET_KEY
openssl rand -hex 32  # 用于 RAG_API_KEY

# 主后端
sudo -u daytrack nano /opt/daytrack/backend_main/.env
# 参考 deploy/.env.production.example，填入实际值

# RAG 后端
sudo -u daytrack nano /opt/daytrack/backend_rag/.env
# 参考同上，RAG_API_KEY 必须与主后端一致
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

4. 异地备份（可选）：将备份文件定期同步到对象存储或其他服务器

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
   sqlite3 /opt/daytrack/backend_main/daytrack.db "RESTORE FROM /opt/daytrack/backups/daytrack_main_YYYYMMDD_HHMMSS.db"
   systemctl start daytrack-main
   ```

