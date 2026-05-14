# DayTrack 后端部署规格说明

## 1. 架构总览

```
Vercel (前端)                    Linux 服务器 (后端)
─────────────────                ────────────────────
daytrack.vercel.app               你的服务器 IP:3001
  │                                     │
  │  ── fetch('/api/auth/login') ──→    │
  │  ←─ { token } ─────────────────     │
  │                                     │
  │  ── fetch('/api/sync/practice') ──→ │
  │     (Authorization: Bearer token)   │
  │  ←─ { records } ───────────────     │
  │                                     │
  └───────────────────────────────      └──────────────────
```

## 2. 技术栈

| 层级 | 技术 | 原因 |
|------|------|------|
| 后端框架 | Express.js | 最轻量，无需额外学习 |
| 数据库 | SQLite (better-sqlite3) | 单文件部署，零配置 |
| 鉴权 | JWT (jsonwebtoken) | 无状态，无需 Session |
| 密码 | bcryptjs | 密码哈希 |
| 进程守护 | PM2 | 崩溃自动重启 |
| 反向代理 | Nginx (可选) | 域名转发 + SSL |

## 3. 数据库设计 (server.db)

### 表: users
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  nickname TEXT DEFAULT '',
  is_paid INTEGER DEFAULT 0,       -- 0=免费, 1=付费
  paid_until TEXT,                  -- 付费到期日 YYYY-MM-DD
  created_at TEXT DEFAULT (datetime('now'))
);
```

### 表: practice_records
```sql
CREATE TABLE practice_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  user_answer TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  is_correct INTEGER NOT NULL,
  subject TEXT NOT NULL,
  chapter TEXT,
  source TEXT NOT NULL,
  source_label TEXT,
  answered_at INTEGER NOT NULL,
  reviewed_count INTEGER DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### 表: activation_codes
```sql
CREATE TABLE activation_codes (
  code TEXT PRIMARY KEY,
  is_used INTEGER DEFAULT 0,
  used_by TEXT,
  used_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
```

## 4. API 接口

### POST /api/auth/register
- Body: `{ username, password }`
- 返回: `{ token, user: { id, username, is_paid } }`
- 错误: 用户名已存在

### POST /api/auth/login
- Body: `{ username, password }`
- 返回: `{ token, user: { id, username, is_paid } }`
- 错误: 用户名或密码错误

### GET /api/auth/profile
- Header: `Authorization: Bearer <token>`
- 返回: `{ user: { id, username, nickname, is_paid, paid_until } }`

### POST /api/sync/practice
- Header: `Authorization: Bearer <token>`
- Body: `{ records: PracticeRecord[] }`
- 返回: `{ synced: number }`

### GET /api/sync/practice
- Header: `Authorization: Bearer <token>`
- Query: `?since=timestamp` (可选，只返回此时间之后的记录)
- 返回: `{ records: PracticeRecord[] }`

### POST /api/payment/activate
- Header: `Authorization: Bearer <token>`
- Body: `{ code: string }`
- 返回: `{ success: true, paid_until: "2027-05-06" }`
- 错误: 激活码无效/已使用

### GET /api/payment/status
- Header: `Authorization: Bearer <token>`
- 返回: `{ is_paid: boolean, paid_until: string | null }`

## 5. 前端改造

### 新增文件
- `src/services/api.ts` — API 客户端，封装 fetch + token 管理
- `src/services/api.ts` 对外暴露: `apiClient.get()`, `apiClient.post()`, `apiClient.setToken()`

### 修改文件
- `src/store/useAuthStore.ts` — 增加 `login`, `register`, `logout`, `checkAuth`, `isPaid`
- `src/pages/SettingsPage.tsx` — 增加登录/注册 UI
- `src/store/usePracticeStore.ts` — 提交错题时同时 POST 到后端
- `src/pages/WrongNotesPage.tsx` — 错题数据从后端拉取（当用户登录时）

### 付费墙设计
- 免费用户: 每日 30 题限制 + 错题本 20 条 + AI 解析 10 次/天
- 付费用户: 全部解锁
- 前端通过 `useAuthStore.getState().isPaid` 判断

## 6. 部署步骤

### 服务器初始化
```bash
# 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# 安装 PM2
npm install -g pm2

# 放后端代码
mkdir -p /app/daytrack-server
# (将 server/ 目录下的文件 scp 到 /app/daytrack-server)

cd /app/daytrack-server
npm install
pm2 start server.js --name daytrack-api
pm2 save
pm2 startup
```

### Vercel 部署
```bash
# 构建前端
npm run build

# 安装 Vercel CLI
npm install -g vercel

# 部署
cd dist
vercel --prod
```

## 7. 安全措施

- 密码用 bcryptjs 哈希，不存明文
- JWT 过期时间 7 天
- 服务器只开放 22(SSH) + 3001(API)
- SQLite 文件权限设为 600
- 前端 token 存 localStorage，每次请求带 Authorization header
