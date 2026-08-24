# backend_main 测试债务清理（A2）+ 打赏功能（B1）设计文档

- 日期：2026-08-23
- 状态：待审阅
- 范围：`backend_main/` 测试隔离重构（A2）+ 前端静态收款码打赏（B1）
- 关联：商用可行性分析结论（2026-08-23 会话）——两项均为小规模商用前的收尾项

## 背景与目标

### A2：测试债务

全量 `cd backend_main && pytest` 当前为 **55 passed / 10 failed**，但 10 个失败全部是测试自身问题，非生产缺陷（已通过"单文件隔离重跑"实证定位）：

1. **陈旧测试（2 个）**：`test_security.py::test_check_quota_pre_deducts_usage`、`test_check_quota_rejects_when_daily_limit_exceeded` 按**二元组**解包 `_check_quota(...)`，而 `routers/rag_proxy.py:198` 的现行契约返回**三元组** `(allowed, error_response, usage)`（commit `dcb2ebb2` 重构后未同步更新测试）。
2. **隔离污染（8 个）**：`tests/` 下 `test_feedback_api`（403）、`test_sync_dedup`（401）、`test_textbook_proxy`（登录失败）、`test_register_dup`（断言 0==1）在全量运行时失败、隔离运行时全过。

**污染根因（机制已实证）**：pytest 按字母序收集，根级 `test_migration.py`、`test_security.py` 排在 `tests/` 目录之前执行。两者通过 `_setup_test_db()` 式的 `importlib.reload(config)` + `importlib.reload(models)` 把全局 `models.engine` 指向临时 SQLite 文件，清理时删除了临时文件，但**既不还原 `DATABASE_URL` 环境变量，也不把 `models` reload 回原库**。后续 `tests/` 下的测试通过 `from models import SessionLocal` 拿到的全局 engine 指向已删除的 DB 文件路径 → 新建空库 → 用户/管理员不存在 → 401/403/断言失败。

`tests/test_init_migrations.py`（commit `225c5737`）已修复过同类问题并建立了正确范式：**结束时把 `DATABASE_URL` 还原为原值并 reload 回全局模块**。A2 的本质就是把该范式提取为共享夹具，推广到两个根级污染源。

**目标**：全量 `pytest` 达到 **65 passed / 0 failed**；单文件运行与全量运行结果一致（消除顺序依赖）。

### B1：打赏功能

商用可行性分析确认：支付模块仅为占位（`backend_main/routers/payment.py`，MVP 未接网关），公测期间高级功能免费（`ENABLE_PAYMENT=false`）。产品定位**不以盈利为主**，仅需提供自愿打赏渠道。

**目标**：用户可从设置页打开打赏弹窗，扫码（微信/支付宝）自愿转账。纯展示、零后端逻辑、不解锁任何权益。

## 方案选择（已与用户确认）

- A2 统一 conftest 隔离夹具（优于 A1 最小修复：根因治理而非逐点补丁；优于 A3 子进程隔离：不引入依赖、不掩盖全局状态问题）
- B1 纯前端静态收款码（优于第三方打赏平台：无外部依赖、国内支付体验好、无需注册；优于自建支付网关：与"非盈利"定位严重不匹配）

## Part A：A2 详细设计

### 组件 1：共享夹具 `tests/conftest.py` 扩展

在现有 `backend_main/tests/conftest.py`（目前仅设置环境变量）中新增 `isolated_models_db` fixture：

```
fixture isolated_models_db():
  职责：为单个测试提供"指向临时 SQLite 库的全局 models"，测试结束无损还原。
  接口：yield (models_module, db_path)
  依赖：os/importlib/tempfile/sqlalchemy（均标准库或已有依赖，无新增）

  setup 流程：
    1. original_url = os.environ.get("DATABASE_URL") 或 config.DATABASE_URL
    2. 创建临时 db 文件，os.environ["DATABASE_URL"] = "sqlite:///{tmp}"
    3. importlib.reload(config); importlib.reload(models)
    4. models.init_db()
    5. yield models, db_path

  teardown 流程（必须严格按序，finally 保证执行）：
    1. models.engine.dispose()          # 释放临时库连接（Windows 删文件的前提）
    2. 还原 DATABASE_URL：
       - original_url 存在 → os.environ["DATABASE_URL"] = original_url
       - original_url 不存在 → del os.environ["DATABASE_URL"]（还原为未设置态）
    3. importlib.reload(config); importlib.reload(models)   # 全局 engine 回到原库
    4. os.unlink(db_path)（PermissionError 容忍，Windows 偶发文件占用）
```

关键设计点：
- **还原而非仅清理**：这是与被污染现状的本质区别，也是 `tests/test_init_migrations.py` 已验证的模式。
- **未设置态还原**：`DATABASE_URL` 原本可能不在环境变量中（默认 `sqlite:///./daytrack.db`），必须区分"还原为某值"与"删除该键"。
- **夹具作用域**：`function` 级。根级测试每个用例独立建库，与现有行为一致。

### 组件 2：`test_security.py` 改造

- 删除私有 `_setup_test_db()` / `_cleanup_db()`（15-38 行），全部 5 个使用点（L46/L119/L156/L249/L274）改用 `isolated_models_db` 夹具。
- 修复 2 个陈旧测试的解包：
  - `test_check_quota_pre_deducts_usage`：`allowed, err = _check_quota(...)` → `allowed, err_resp, usage = _check_quota(...)`；`err.status_code` 断言改为 `err_resp.status_code`。
  - `test_check_quota_rejects_when_daily_limit_exceeded`：同样三元组解包，`err.status_code == 429` → `err_resp.status_code == 429`。
- `sys.path.insert` 保留（根级文件导入 `routers.rag_proxy` 需要）。

### 组件 3：`test_migration.py` 改造

两个测试函数（`test_is_paid_column_added_to_existing_users_table` 及第二个迁移用例，L71 附近）内联的"改 env + reload + finally dispose + unlink"逻辑改为使用 `isolated_models_db` 夹具；其中"先用旧 schema 建表"的前置步骤保留在测试函数体内（在拿到夹具的临时库后建旧表）。

### 数据流（A2）

```
pytest 收集（字母序）
  test_migration.py ──┐
  test_security.py ───┤ 每个测试：fixture 建临时库 → reload 指向 → 测试体
                      │          → finally：dispose → 还原 env → reload 回原库 → 删文件
  tests/*.py ─────────┴─ 不再受前面文件影响，全局 models 始终指向原库
```

### 错误处理（A2）

- teardown 各步骤容错分级：
  - `engine.dispose()`、`os.unlink()` 失败 → **静默容忍**（Windows 文件占用已知问题，泄漏一个临时文件可接受）；
  - 还原 `DATABASE_URL` + reload 失败 → **直接抛出**让 pytest 标记该测试错误（静默吞掉会继续污染后续测试，暴露优于掩盖）。
- 顺序保证：dispose 必须在 unlink 之前执行完毕。

### 测试策略（A2）

- 验收即回归：全量 `pytest` 65/65 绿。
- 顺序验证：`pytest test_security.py tests/test_sync_dedup.py`、`pytest test_migration.py tests/test_feedback_api.py` 等"根级在前 + 敏感文件在后"组合逐对验证。
- 重复全量运行 2 次确认稳定。

## Part B：B1 详细设计

### 组件

1. **静态资源** `public/donate/`
   - `wechat.jpg`、`alipay.jpg` —— 收款码图片。首次提交放置占位图（含"替换为真实收款码"文字说明），README 注明：建议 ≤800×800px、<500KB、JPG/PNG。
   - PWA 注意：`vite-plugin-pwa` 的 precache 会自动收录 `public/` 资源，无需额外配置。

2. **弹窗组件** `src/components/DonationDialog.tsx`
   - 职责：展示打赏弹窗。Props：`open: boolean`、`onClose: () => void`。
   - 结构：标题"支持项目" + 说明文案（"项目公测期间完全免费，所有功能无门槛使用。如果它帮到了你，欢迎请作者喝杯咖啡 ☕"）+ 微信/支付宝两张收款码并排展示（各带标签）+ 关闭按钮。
   - 复用项目现有 Dialog/Modal 惯例（与反馈弹窗、激活码弹窗同构样式）。
   - 图片 `onError` 降级：显示"收款码加载失败，请稍后再试"占位块，避免白块。

3. **入口卡片** `src/pages/SettingsPage.tsx`
   - 页面**末尾**（付费状态卡片之后）新增"支持项目"卡片，样式与现有卡片一致，含一行简介 + "打赏支持"按钮，点击 `setDonateOpen(true)`。
   - 不受 `ENABLE_PAYMENT` 控制（打赏 ≠ 付费功能）；无任何条件隐藏逻辑。

### 数据流（B1）

```
SettingsPage ──点击"打赏支持"──> DonationDialog(open)
                                    ├─ <img src="/donate/wechat.jpg">
                                    └─ <img src="/donate/alipay.jpg">
无后端调用、无 store、无 localStorage、无埋点。
```

### 错误处理（B1）

- 图片 404/加载失败 → onError 降级文案（见组件 2）。
- 无网络态无需特殊处理（图片本地静态资源，随 CDN/Edge Pages 分发）。

### 测试策略（B1）

- `src/components/__tests__/DonationDialog.test.tsx`：
  - open 时渲染两张收款码（alt/role 断言）；
  - onClose 触发（关闭按钮/遮罩）；
  - 图片 onError 后出现降级文案。
- `src/pages/__tests__/SettingsPage` 相关测试补充：设置页存在"支持项目"卡片，点击后弹窗打开（与现有 SettingsPage 测试同构，Router 包裹遵循 commit `225c5737` 的先例）。

### 边界与明确不做（B1）

- 不解锁任何权益（`is_paid` 与打赏完全无关）。
- 不记录打赏行为、不做打赏排行/鸣谢列表（YAGNI，未来需要再议）。
- 不接第三方平台、不做自动到账确认。
- 不受 `ENABLE_PAYMENT` 开关影响。

## 实施顺序

1. B1（独立、低风险、可先行交付）
2. A2（夹具提取 → test_security 改造 → test_migration 改造 → 全量验证）
3. 每步独立 commit，`pytest`/`vitest`/`npm run lint` 全绿为提交门槛。

## 验收清单

- [ ] `cd backend_main && pytest`：65 passed / 0 failed
- [ ] `pytest test_security.py tests/test_sync_dedup.py` 与全量结果一致
- [ ] `pytest test_migration.py tests/test_feedback_api.py` 与全量结果一致
- [ ] `npm run test`：680+ 通过（含新增 DonationDialog/SettingsPage 用例）
- [ ] `npm run lint`：0 告警
- [ ] 设置页可见"支持项目"卡片，弹窗展示两张收款码
