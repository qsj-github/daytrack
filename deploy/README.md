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

```bash
chmod +x /opt/daytrack/deploy/scripts/backup_db.sh
# 添加定时任务（每天 3:00 备份）
sudo crontab -e
# 添加：0 3 * * * /opt/daytrack/deploy/scripts/backup_db.sh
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
# 本地构建（替换为服务器 IP）
VITE_API_URL=http://你的服务器IP npm run build

# dist/ 目录上传到 BytePlus Edge Pages
# 配置自定义域名（后续有域名时绑定）
```

## 后续有域名时

1. 域名 DNS 指向服务器 IP
2. `sudo certbot --nginx -d api.yourdomain.com`（自动加 HTTPS）
3. 重新构建前端：`VITE_API_URL=https://api.yourdomain.com npm run build`
4. 更新后端 `.env` 的 `CORS_ORIGINS=https://app.yourdomain.com`

## 常见问题

### Q: 4G 3M 带宽够用吗？
A: 够用。RAG 流式响应 300 字以内 ≈ 1KB/次，3M 带宽可同时支持 ~380 并发流。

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
