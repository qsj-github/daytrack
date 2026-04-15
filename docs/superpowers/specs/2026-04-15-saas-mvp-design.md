# DayTrack SaaS MVP 设计方案

**状态**: 待实现
**优先级**: P0
**日期**: 2026-04-15
**范围**: 最小可用版本（个人 Pro 版）

---

## 1. 功能概述

DayTrack 从纯本地应用升级为 **Freemium SaaS** 模式：

- **免费版**：本地使用，IndexedDB 存储，无云端功能
- **Pro 版**（$9.9/月 或 ￥68/月）：云端同步 + 多设备 + AI 助手

MVP 阶段仅支持**个人版 Pro**，团队版延后。

---

## 2. 核心流程

### 2.1 用户旅程地图

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
│ 免费用户 │───▶│ 发现功能 │───▶│ 付费触发 │───▶│ 支付开通 │
│ 本地使用 │    │ 云端同步 │    │ 弹窗提示 │    │ Paddle  │
└─────────┘    └─────────┘    └─────────┘    └─────────┘
                                           │
                                           ▼
                                    ┌─────────┐
                                    │ 数据迁移 │
                                    │ 本地→云端│
                                    └─────────┘
```

### 2.2 数据迁移流程

```
用户登录 Pro 账户
       │
       ▼
检测本地数据是否存在
       │
       ├─ 是 ──▶ 显示迁移向导
       │          "发现 127 条任务、38 篇日记"
       │          [立即迁移] [跳过]
       │
       ▼
分页读取本地 IndexedDB
       │
       ▼
POST /api/migrate (批量上传)
       │
       ▼
云端返回成功 → 清空本地数据（可选保留备份）
```

### 2.3 手动同步流程

```
点击"同步"按钮
       │
       ▼
检查用户权限（Pro？）
       │
       ├─ 否 ──▶ 显示付费墙弹窗
       │          "升级 Pro 解锁云端同步"
       │          [￥68/月] [取消]
       │
       ▼
获取本地变更（自上次同步）
       │
       ▼
POST /api/sync { additions, updates, deletes }
       │
       ▼
服务端写入 PostgreSQL
       │
       ▼
返回最新全量数据
       │
       ▼
前端更新本地 IndexedDB
```

---

## 3. 技术架构

### 3.1 系统架构图

```
┌──────────────────────────────────────────────────────────┐
│                   前端 (React + Vite)                     │
├──────────────────────────────────────────────────────────┤
│  Zustand Store                                           │
│  ├─ localState (IndexedDB)                               │
│  ├─ remoteState (云端缓存)                                │
│  ├─ syncQueue (变更队列)                                  │
│  └─ user { id, plan, token }                             │
│                                                          │
│  API Client (Axios/Fetch)                                │
│  ├─ POST /auth/login                                     │
│  ├─ POST /api/sync                                       │
│  ├─ POST /api/migrate                                    │
│  └─ GET  /api/user/status                                │
│                                                          │
│  UI 组件                                                  │
│  ├─ SyncButton (检测 plan)                               │
│  ├─ PaywallBanner (升级提示)                              │
│  ├─ DataMigrator (迁移向导)                               │
│  └─ UserProfile (订阅管理)                                │
└──────────────────────────────────────────────────────────┘
                          │ HTTPS
                          ▼
┌──────────────────────────────────────────────────────────┐
│             后端 API (Node.js + Express)                  │
├──────────────────────────────────────────────────────────┤
│  Middleware Stack                                        │
│  ├─ authenticateJWT (所有 /api/*)                        │
│  ├─ checkProAccess (仅 /sync/*)                          │
│  └─ rateLimit (1000 req/hour)                            │
│                                                          │
│  Routes                                                  │
│  ├─ POST   /auth/register   注册                          │
│  ├─ POST   /auth/login       登录                          │
│  ├─ POST   /auth/refresh     Refresh Token                │
│  ├─ GET    /api/user         当前用户信息                  │
│  ├─ POST   /api/sync         手动同步（Pro）               │
│  ├─ POST   /api/migrate      数据迁移                    │
│  ├─ GET    /api/subscription 订阅状态                     │
│  ├─ POST   /payment/create-checkout 创建支付订单           │
│  └─ POST   /webhook/paddle   Paddle webhook               │
│                                                          │
│  Services                                               │
│  ├─ AuthService (bcrypt + JWT)                          │
│  ├─ DataService (Prisma CRUD)                           │
│  ├─ SyncService (冲突处理)                                │
│  ├─ PaymentService (Paddle SDK)                          │
│  └─ AIService (OpenAI 调用)                              │
└──────────────────────────────────────────────────────────┘
                          │
                          ▼
┌──────────────────────────────────────────────────────────┐
│      数据库 + 缓存 (PostgreSQL + Redis on Upstash)        │
├──────────────────────────────────────────────────────────┤
│  PostgreSQL (主数据)                                      │
│  ├─ users                                                │
│  ├─ tasks                                                │
│  ├─ pages                                                │
│  ├─ activities                                           │
│  ├─ subscriptions (Paddle 订阅记录)                        │
│  └─ sync_sessions (设备同步状态)                           │
│                                                          │
│  Redis (会话 + 缓存)                                      │
│  ├─ jwt_blacklist (登出黑名单)                            │
│  ├─ rate_limit (限流计数)                                 │
│  └─ session (Refresh Token 存储)                          │
└──────────────────────────────────────────────────────────┘
```

---

## 4. 数据库 Schema

### 4.1 用户表（users）
```prisma
model User {
  id                 String           @id @default(cuid())
  email              String           @unique
  passwordHash       String
  name               String?
  avatar             String?
  plan               Plan             @default(FREE)
  paddleSubscriberId String?          @unique  // Paddle 订阅者 ID
  subscriptionEnd    DateTime?        // 订阅到期时间
  aiProvider         String?          // "openai"
  aiApiKeyEncrypted  String?          // AES-256 加密存储
  createdAt          DateTime         @default(now())
  updatedAt          DateTime         @updatedAt

  relations
  workspaces         WorkspaceMember[]
  tasks              Task[]
  pages              Page[]
  activities         Activity[]
  syncSessions       SyncSession[]
}
```

### 4.2 订阅表（subscriptions）
```prisma
enum Plan {
  FREE
  PRO_MONTHLY
  PRO_YEARLY
}

model Subscription {
  id                     String   @id @default(cuid())
  userId                 String
  paddleSubscriptionId   String   @unique
  plan                   Plan
  status                 SubscriptionStatus  // ACTIVE / CANCELED
  currentPeriodStart     DateTime
  currentPeriodEnd       DateTime
  createdAt              DateTime @default(now())
  updatedAt              DateTime @updatedAt

  user User @relation(fields: [userId], references: [id])
}
```

### 4.3 同步会话表（sync_sessions）
```prisma
model SyncSession {
  id        String   @id @default(cuid())
  userId    String
  deviceId  String   // 设备指纹（浏览器指纹 + 设备名）
  deviceName String? // 用户自定义设备名
  lastSync  DateTime @default(now())
  checksum  String?  // 本地数据校验和
  
  user User @relation(fields: [userId], references: [id])
  
  @@unique([userId, deviceId])
}
```

### 4.4 任务/页面/活动扩展
在现有模型上增加 `userId` 字段：

```prisma
model Task {
  id          String   @id @default(cuid())
  userId      String   // ← 新增：归属用户
  workspaceId String?  // 团队版预留
  // ... 其他字段
  user        User     @relation(fields: [userId], references: [id])
}

model Page {
  id          String   @id @default(cuid())
  userId      String
  workspaceId String?
  // ... 其他字段
  user        User     @relation(fields: [userId], references: [id])
}

model Activity {
  id        String   @id @default(cuid())
  userId    String   // ← 新增
  // ... 其他字段
  user      User     @relation(fields: [userId], references: [id])
}
```

---

## 5. API 设计规范

### 5.1 认证接口

```typescript
// POST /auth/register
Request:
{
  email: string;
  password: string;
  name?: string;
}

Response:
{
  user: { id, email, name, plan: "FREE" };
  tokens: {
    accessToken: string;  // 15分钟过期
    refreshToken: string; // 30天过期
  };
}

// POST /auth/login
Request:
{
  email: string;
  password: string;
}

Response: 同上

// POST /auth/refresh
Request:
{ refreshToken: string }

Response:
{ accessToken: string }
```

### 5.2 同步接口

```typescript
// POST /api/sync (需要 Pro 权限)
Headers: { Authorization: Bearer <accessToken> }

Request:
{
  since: string;        // ISO timestamp, 上次同步时间
  changes: {
    tasks: Array<{ op: "add"|"update"|"delete"; data: Task }>;
    pages: Array<{ op: "add"|"update"|"delete"; data: Page }>;
    activities: Array<{ op: "add"|"update"|"delete"; data: Activity }>;
  };
}

Response:
{
  success: boolean;
  data: {
    tasks: Task[];
    pages: Page[];
    activities: Activity[];
  };
  serverTime: string;
}
```

### 5.3 数据迁移接口

```typescript
// POST /api/migrate (需要认证，首次登录后调用)
Request: 分页上传
{
  batch: number;        // 批次号
  totalBatches: number; // 总批次数
  tasks: Task[];
  pages: Page[];
  activities: Activity[];
}

Response:
{
  success: boolean;
  batch: number;
  received: number; // 服务器接收数量
}
```

### 5.4 订阅接口

```typescript
// POST /payment/create-checkout
Request:
{
  plan: "PRO_MONTHLY" | "PRO_YEARLY";
  successUrl: string;
  cancelUrl: string;
}

Response:
{
  checkoutUrl: string; // Paddle 支付页面
}

// GET /api/subscription/status
Response:
{
  plan: "FREE" | "PRO_MONTHLY" | "PRO_YEARLY";
  isActive: boolean;
  currentPeriodEnd: string | null;
}
```

### 5.5 AI 接口（Pro 功能）

```typescript
// POST /api/ai/generate-report
Request:
{
  type: "weekly" | "monthly";
  startDate: string;
  endDate: string;
  data: { tasks: Task[]; pages: Page[]; activities: Activity[] };
}

Response:
{
  report: string; // AI 生成的 Markdown 报告
}
```

---

## 6. 前端集成设计

### 6.1 状态管理扩展

在 `usePageStore` / `useTaskStore` 中增加同步队列：

```typescript
interface SyncState {
  isSyncing: boolean;
  lastSyncTime: number | null;
  pendingChanges: number; // 未同步的变更数
  syncError: string | null;
}

// 同步动作
const enqueueChange = (type: 'task'|'page'|'activity', op: 'add'|'update'|'delete', data: any) => {
  // 加入队列
  // 如果在线，立即触发同步
};

const triggerSync = async () => {
  // 检查 Pro 权限
  if (!user.plan.includes('PRO')) {
    setShowPaywall(true);
    return;
  }
  // 发送变更到服务器
};
```

### 6.2 付费墙组件

```tsx
// components/PaywallBanner.tsx
export function PaywallBanner({ feature }: { feature: string }) {
  return (
    <div className="bg-gradient-to-r from-primary-50 to-indigo-50 border border-primary-200 rounded-2xl p-6">
      <h3>升级到 Pro 解锁 {feature}</h3>
      <p>￥68/月 或 ￥699/年</p>
      <button onClick={createCheckout}>立即升级</button>
    </div>
  );
}
```

### 6.3 同步按钮

```tsx
// components/SyncButton.tsx
export function SyncButton() {
  const { user, triggerSync, isSyncing } = useAuthStore();
  
  const handleClick = async () => {
    if (user?.plan === 'FREE') {
      setShowPaywall(true);
      return;
    }
    await triggerSync();
  };
  
  return (
    <button onClick={handleClick} disabled={isSyncing}>
      {isSyncing ? '同步中...' : '同步到云端'}
    </button>
  );
}
```

### 6.4 数据迁移向导

```tsx
// components/DataMigrator.tsx
export function DataMigrator() {
  const { localStats, migrateToCloud } = useMigration();
  
  return (
    <Modal>
      <h2>检测到本地数据</h2>
      <p>任务：{localStats.tasks} 条</p>
      <p>日记：{localStats.pages} 篇</p>
      <button onClick={migrateToCloud}>立即迁移</button>
      <button onClick={() => skipMigration()}>稍后再说</button>
    </Modal>
  );
}
```

---

## 7. 安全设计

### 7.1 数据加密

**敏感字段加密存储**（用户可选）：
- AI API Key：AES-256 加密（用户密码派生密钥）
- 用户数据：传输层 TLS 1.3（HTTPS），数据库层透明加密（Railway 提供）

### 7.2 认证安全

```typescript
// JWT 配置
ACCESS_TOKEN_EXPIRE = 15 * 60; // 15 分钟
REFRESH_TOKEN_EXPIRE = 30 * 24 * 60 * 60; // 30 天

// Refresh Token 存储于 Redis（Upstash）
// 每次刷新后，旧 token 加入黑名单
```

### 7.3 支付安全

- Paddle webhook 签名验证（防止伪造）
- 订阅状态变更通过 webhook 异步更新，避免前端篡改
- 后端定期轮询 Paddle API 验证订阅状态（双重检查）

### 7.4 限流

```typescript
// 限制：1000 次 API 调用/小时（免费版）
// Pro 版：10000 次/小时
const rateLimit = require('express-rate-limit');
```

---

## 8. 冲突处理策略

### 场景：同一用户在两个设备上修改同一任务

**策略：Last-Write-Wins（LWW）**

```typescript
// 每个记录增加 version 字段
model Task {
  id: string;
  title: string;
  version: number; // 递增
  updatedAt: DateTime;
}

// 同步时
if (incoming.version > local.version) {
  // 云端版本新，覆盖本地
  applyRemoteChange();
} else if (incoming.version < local.version) {
  // 本地版本新，推送到云端
  pushLocalChange();
} else {
  // 版本相同，合并（简单场景可跳过）
}
```

**备注**：MVP 阶段可简化——直接覆盖，用户自行解决冲突。

---

## 9. 错误处理

### 9.1 同步失败

```
同步失败：网络错误
└─ 自动重试（指数退避）：1s → 2s → 4s → 8s（最多 3 次）
└─ 失败后变更留在队列，下次手动同步重试
```

### 9.2 支付失败

```
支付失败：用户取消或支付失败
└─ 返回原页面，提示"支付未完成，可重试"
└─ 不创建订阅记录
```

### 9.3 数据迁移中断

```
迁移中断（网络错误）
└─ 支持断点续传（记录已迁移批次）
└─ 用户可重新登录继续迁移
```

---

## 10. 监控与日志

### 后端监控（最小化）

```typescript
// 关键事件日志
logger.info({
  event: "user_registered",
  userId: user.id,
  plan: user.plan
});

logger.info({
  event: "payment_success",
  userId: user.id,
  plan: plan,
  amount: amount
});

logger.error({
  event: "sync_failed",
  userId: user.id,
  error: err.message
});
```

**建议工具**：
- Sentry（免费版）：错误追踪
- PostHog（免费版）：产品分析（可选）

---

## 11. 实施路线图（MVP）

### Phase 1：后端基础（2 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| 搭建 Express + TypeScript 项目 | 2 天 | `server/` 目录 |
| 配置 Prisma + PostgreSQL | 1 天 | `schema.prisma` + 数据库 |
| 用户认证（注册/登录/JWT） | 3 天 | `/auth/*` API |
| 基础 CRUD API（Tasks/Pages） | 3 天 | `/api/*` |
| 部署后端到 Railway | 1 天 | 线上 API |

### Phase 2：付费墙 + 支付（1 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| 集成 Paddle SDK | 2 天 | `/payment/create-checkout` |
| 实现 webhook 处理 | 1 天 | `/webhook/paddle` |
| 用户订阅状态管理 | 2 天 | `plan` 字段 + 中间件 |
| 前端付费墙 UI | 2 天 | PaywallBanner 组件 |

### Phase 3：数据迁移（1 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| 迁移 API（批量上传） | 2 天 | `/api/migrate` |
| 迁移向导 UI | 2 天 | DataMigrator 组件 |
| 冲突处理策略 | 1 天 | `version` 字段 + LWW |

### Phase 4：手动同步（1-2 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| 同步 API（增量同步） | 3 天 | `/api/sync` |
| 同步队列管理（前端） | 3 天 | `syncQueue` store |
| 同步按钮 + 状态显示 | 2 天 | SyncButton 组件 |
| 同步冲突处理（简化） | 2 天 | LWW 覆盖策略 |

### Phase 5：前端集成（1 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| Auth Context（登录状态） | 2 天 | useAuthStore |
| API Client 封装 | 1 天 | `utils/api.ts` |
| 付费墙全局提示 | 1 天 | PaywallProvider |
| 用户设置页面（订阅管理） | 2 天 | Settings → Subscription |

### Phase 6：AI 助手（1 周，Pro 功能）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| OpenAI 集成（用户自填 Key） | 2 天 | AIService |
| 周报生成功能 | 2 天 | `/api/ai/report` |
| AI 设置页面（Key 管理） | 1 天 | 加密存储 |

### Phase 7：测试 + 上线（1 周）
| 任务 | 工作量 | 产出 |
|------|--------|------|
| 全流程测试（免费/付费） | 3 天 | 测试用例 |
| 部署后端到 Railway | 1 天 | 生产环境 |
| 前端环境变量配置 | 1 天 | `.env` |
| 文档 + 上线公告 | 2 天 | README 更新 |

---

## 12. 成本估算

| 项目 | 月成本 | 备注 |
|------|--------|------|
| Railway（后端） | $5 | Hobby 计划，$5/月 |
| PostgreSQL（Railway） | 免费 | 包含在 Hobby 套餐 |
| Redis（Upstash） | 免费 | 10K 次/月 |
| 域名 + SSL | ￥60/年 | 可选 |
| Paddle 手续费 | 交易额的 ~10% | 从用户支付中扣除 |
| **总计（固定）** | **￥35/月** | 用户数 < 1000 时 |

---

## 13. 风险评估

| 风险 | 影响 | 应对措施 |
|------|------|----------|
| **支付宝/微信申请被拒** | 无法收付款 | 使用 Paddle 过渡 |
| **数据丢失** | 严重 | 迁移前备份 + 事务回滚 |
| **支付成功率低** | 收入损失 | 优化支付流程 + 提供人工通道 |
| **后端维护成本高** | 人力投入 | 用 Serverless 降低运维 |
| **用户数据隐私投诉** | 法律风险 | GDPR 合规 + 数据导出功能 |

---

## 14. 未来扩展（V2）

- **团队协作**：Workspace + 成员 + 权限
- **实时协作**：WebSocket + CRDT
- **移动端 App**：React Native
- **高级统计**：时间分析图表 + 预测
- **第三方集成**：Calendly、Notion 同步

---

## 15. 验收标准

- [ ] 用户可注册/登录（JWT）
- [ ] 免费用户使用本地功能无限制
- [ ] 点击"同步"按钮时，Pro 用户可手动同步
- [ ] 付费墙弹窗正确显示（未升级用户）
- [ ] 数据迁移：本地 → 云端（100% 数据保留）
- [ ] 订阅状态正确更新（支付成功后立即生效）
- [ ] AI 助手功能（Pro 用户可配置 OpenAI Key）
- [ ] 后端 API 通过 Postman 测试
- [ ] 所有测试通过（Vitest）
- [ ] 生产环境部署成功（Railway + Vercel）