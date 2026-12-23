# DayTrack 移植说明

本仓库分支为 `main`，最新提交带标签 `v1.0.0`，包含从原始上传包基线到 batch6 的全部提交。以下命令均按“拿到交付包后从零开始”的顺序编写。

---

## 1. 解压带 `.git` 的完整包

交付的带 git 包为 `DayTrack-final-git.zip`，压缩包顶层目录为 `DayTrack/`，内含完整 `.git`。

```bash
# 推荐用 unzip（保留文件权限）
unzip DayTrack-final-git.zip -d ~/daytrack-delivery

# 如系统 unzip 对中文文件名处理异常，可用 Python zipfile：
# python3 -c "import zipfile; zipfile.ZipFile('DayTrack-final-git.zip').extractall('/home/you/daytrack-delivery')"

cd ~/daytrack-delivery/DayTrack

# 核对提交、分支、标签与工作区
git branch --show-current      # 应输出 main
git log --oneline              # 应看到全部提交（基线 + 各批次 + docs/scripts + 本说明）
git tag -l                     # 应看到 v1.0.0
git status --short             # 应为空（干净）
```

## 2. 从 bundle clone

交付的单文件 bundle 为 `DayTrack-final.bundle`，包含 `main` 分支、全部提交和 `v1.0.0` 标签。

```bash
git clone -b main /path/to/DayTrack-final.bundle DayTrack
cd DayTrack

git branch --show-current      # main
git log --oneline              # 全部提交
git tag -l                     # v1.0.0
git status --short             # 空
```

> clone 后工作区不包含被 `.gitignore` 忽略的内容（`node_modules`、`dist`、venv、`.env`、`backend_rag/data` 等），需要按第 4 节自行补齐。

## 3. 把提交 cherry-pick 到已有仓库

如果用户已有一个 DayTrack 仓库，可把 bundle 作为临时 remote 拉取，再挑选需要的提交；**不要 rebase 或强制覆盖已有历史**。

```bash
cd /path/to/existing-DayTrack
git remote add daytrack /path/to/DayTrack-final.bundle
git fetch daytrack main --tags

# 查看可挑选的提交（基线提交为 8c68128：从原始上传包重建基线并补充 .gitignore）
git log --oneline daytrack/main

# 方式 A：按顺序 cherry-pick 基线之后的全部提交（含各批修复、docs/scripts、本说明）
git cherry-pick 8c68128..daytrack/main

# 方式 B：只挑需要的提交（示例，按 git log 中的实际 SHA 替换）
# git cherry-pick <sha1> <sha2> <sha3>
```

- 遇到冲突时按提示解决后执行 `git add <file> && git cherry-pick --continue`；想放弃本次挑选执行 `git cherry-pick --abort`。
- 若已有仓库已经包含部分补丁，只挑尚未包含的提交即可；可用 `git log --oneline` 对照提交标题。
- 挑选完成后可清理临时 remote：`git remote remove daytrack`；标签可用 `git fetch daytrack main --tags` 带入，或手动 `git tag v1.0.0 <对应提交>`。

## 4. 需要自己补齐的内容（均被 `.gitignore` 忽略，不在交付包内）

| 项目 | 位置/默认值 | 补齐方法 |
| --- | --- | --- |
| 前端依赖 | `node_modules/` | 在项目根执行 `npm ci`（Node 22+；如默认镜像不支持 audit，可加 `--registry=https://registry.npmjs.org` 仅用于 audit/安装）。构建：`npm run build`（产物 `dist/` 也不入库，部署到 CDN/静态服务器） |
| backend_main venv | `backend_main/.venv/` 或独立 venv | `cd backend_main && python3.10 -m venv .venv && .venv/bin/pip install -r requirements.txt`（跑测试再装 `pytest`） |
| backend_rag venv | `backend_rag/.venv/` 或独立 venv | `cd backend_rag && python3.10 -m venv .venv && .venv/bin/pip install -r requirements.txt`（跑测试再装 `pytest`、`pytest-asyncio`） |
| **ChromaDB 持久化目录** | `backend_rag/data/`（`backend_rag/config.py:14` 默认 `CHROMA_PERSIST_DIR="./data"`） | **交付包与原始上传包均未包含该目录**。请从现有部署备份恢复 `backend_rag/data/`（含 `chroma.sqlite3` 及向量段文件），或用 `data_pipeline/rag_embed/` 重新灌库；确保运行用户可读写并纳入备份。该目录不入 git |
| 环境变量 `.env` | `backend_main/.env`、`backend_rag/.env` | 参考 `deploy/.env.production.example` / `.env.example` 生成；或按 `deploy/setup.sh` 的 SECTION 拆分逻辑生成；`chmod 600`。必须设置 `ENV=production`、`SECRET_KEY`、`ADMIN_PASSWORD`、`CORS_ORIGINS`、`DATABASE_URL`、`RAG_API_KEY`、`LLM_API_KEY` 等；前端构建需 `VITE_API_URL`（生产必须 HTTPS）。不要提交 `.env` |
| 数据库文件 | `backend_main/daytrack.db`（默认，已忽略） | 新部署由服务启动时自动创建/迁移；从旧部署迁移时恢复备份的 `daytrack.db`（建议停服或使用 `.backup` 一致快照），WAL/SHM 文件不入 git |
| 教材 PDF（可选） | `/var/www/daytrack/textbooks/`（Nginx alias）或 `public/data/textbooks/` | 按 `public/data/textbooks/README.md` 放置；PDF 体积大且已忽略，不入 git |
| TLS 证书 / 域名 | `/etc/letsencrypt/live/<api-domain>/...` | 替换 `deploy/nginx/daytrack.conf` 中 `api.yourdomain.com`、`app.yourdomain.com` 与证书路径；可用 certbot 申请证书 |
| 其他部署文件 | `deploy/` 内脚本/unit | 部署到 `/opt/daytrack` 后按 `deploy/README.md` 安装 systemd、cron、logrotate |

## 5. `nginx -t` 与重启命令

```bash
# 1) 部署/更新 Nginx 配置（先确认域名与证书路径已替换，且 grep yourdomain 为 0）
sudo install -m 0644 /opt/daytrack/deploy/nginx/daytrack.conf /etc/nginx/conf.d/daytrack.conf
sudo nginx -t
sudo systemctl reload nginx        # 配置有误时 nginx -t 会失败，不要 reload

# 2) 安装/更新 systemd 服务
sudo cp /opt/daytrack/deploy/systemd/daytrack-main.service /etc/systemd/system/
sudo cp /opt/daytrack/deploy/systemd/daytrack-rag.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now daytrack-main daytrack-rag

# 3) 修改 .env / 代码 / 依赖后重启
sudo systemctl restart daytrack-main daytrack-rag
sudo systemctl status daytrack-main daytrack-rag --no-pager
sudo journalctl -u daytrack-main -u daytrack-rag -n 100 --no-pager

# 4) 健康检查
curl -fsS https://api.<你的域名>/health
```

本机开发/验证（不经过 Nginx）：

```bash
cd backend_main && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 3001
cd backend_rag  && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
npm run dev     # 前端 Vite 开发服务器
```

> 说明：`backend_rag/data` 在原始上传包中缺失，已按要求保持现状，需部署方按第 4 节恢复或重建。
