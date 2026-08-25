# backend_main 测试债务清理（A2）+ 打赏功能（B1）实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复 backend_main 全量 pytest 的隔离污染与陈旧测试（65/65 绿），并在前端新增纯静态收款码打赏功能。

**Architecture:** A2 将 `tests/test_init_migrations.py` 已验证的"reload 回原库"范式提取为共享 fixture `isolated_models_db`，改造根级 `test_security.py` 与 `test_migration.py` 两个污染源（消除顺序依赖 + 修复 2 个三元组解包错误测试）。B1 为纯前端静态功能：`public/donate/` 收款码 + `DonationDialog.tsx` 弹窗 + SettingsPage 末尾入口，零后端逻辑。

**Tech Stack:** 后端 pytest / importlib.reload / SQLAlchemy；前端 React 18 + TypeScript + Tailwind + lucide-react + Vitest + @testing-library/react。

**Spec:** `docs/superpowers/specs/2026-08-23-test-debt-cleanup-and-donation-design.md`

---

## 文件结构

**A2（backend_main/）**
- Create `tests/conftest.py::isolated_models_db` fixture（扩展到现有 conftest，仅追加 fixture，不替换环境变量设置）
- Modify `test_security.py` — 删除 `_setup_test_db`/`_cleanup_db`，5 处改用 fixture；2 处三元组解包
- Modify `test_migration.py` — 2 个测试改用它 fixture

**B1（src/）**
- Create `public/donate/wechat.jpg`、`public/donate/alipay.jpg`（占位图）
- Create `src/components/DonationDialog.tsx`
- Modify `src/pages/SettingsPage.tsx` — 末尾加"支持项目"卡片 + 弹窗状态
- Create `src/components/__tests__/DonationDialog.test.tsx`

**测试命令**
- A2: `cd backend_main && pytest -q`（默认解释器，正式环境用 `.venv/bin/python` 或 `E:\conda\python.exe`）
- B1: `npm run test` 与 `npm run lint`

---

## Part A：A2 测试债务清理

### Task 1: 在 tests/conftest.py 添加 isolated_models_db fixture

**Files:**
- Modify: `backend_main/tests/conftest.py:7`（追加 fixture，保留顶部环境变量设置不删除）

- [ ] **Step 1: 在 conftest.py 末尾追加如下 fixture**

```python
import os  # noqa: E402  (追加在文件末尾；如顶部已 import os 则复用)
import importlib  # noqa: E402
import tempfile  # noqa: E402
import pytest  # noqa: E402


@pytest.fixture
def isolated_models_db():
    """提供指向临时 SQLite 库的全局 models，测试结束无损还原。

    根级 test_migration.py / test_security.py 通过 reload config/models 切换
    临时库。若结束时不还原 DATABASE_URL 与全局 modules，后续 tests/ 下的
    测试会对着已删除的空库运行（401/403/断言失败）。本 fixture 封装
    "配置临时库 -> 测试 -> dispose -> 还原 env -> reload 回原库" 的完整闭环。

    还原 key 用 had_env 精确记录"环境变量原本是否存在"，避免原本未设置时
    错误写回默认值。
    """
    had_env = "DATABASE_URL" in os.environ
    original_db_url = os.environ.get("DATABASE_URL")

    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"

    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()

    try:
        yield models, db_path
    finally:
        # 1) 释放临时库连接（Windows 删文件前提）
        try:
            models.engine.dispose()
        except Exception:
            pass
        # 2) 还原 DATABASE_URL 到原状态
        if had_env:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        # 3) reload 回原库（失败必须抛出，避免静默污染后续测试）
        importlib.reload(config)
        importlib.reload(models)
        # 4) 清理临时文件（含 WAL 衍生文件）
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass
```

> 说明：conftest 无独立测试。此 fixture 的验证在 Task 2/3 改造完成后执行全量测试（Task 4 Step 1）。`test_migration.py` **不直接使用本 fixture**（其"旧 schema 建表 → init_db 迁移"必须先建旧表再 init，与 fixture 的即时 init_db 冲突），改为在 Task 3 用 `_restore_original_modules` helper 修复还原——详见 Task 3。

- [ ] **Step 2: 提交**

```bash
git add backend_main/tests/conftest.py
git commit -m "test(backend): 添加 isolated_models_db 隔离夹具用于临时库还原"
```

---

### Task 2: 改造 test_security.py 使用 fixture 并修复陈旧测试

**Files:**
- Modify: `backend_main/test_security.py:15-38`（删除 `_setup_test_db`/`_cleanup_db`）
- Modify: `backend_main/test_security.py:44-92`（测试一改用 fixture）
- Modify: `backend_main/test_security.py:117-184`（测试二、三：fixture + 三元组解包）
- Modify: `backend_main/test_security.py:247-302`（测试四、五改用 fixture）

- [ ] **Step 1: 删除私有 helper，替换测试一**

将 `_setup_test_db`/`_cleanup_db` 函数（15-38 行）整体删除。把测试一函数签名与 setup 替换为：

```python
def test_is_paid_user_expired_subscription_returns_false(isolated_models_db):
    """付费过期的用户不应享受付费额度。"""
    models, db_path = isolated_models_db
    # ... 测试正文保持不变（from auth import ... 及断言全部不动）...
```

原测试一结尾的 `finally: _cleanup_db(models, db_path)` 一并删除（fixture 已负责清理）。

- [ ] **Step 2: 修改测试二（三元组解包）**

原始（L140）：
```python
        allowed, err = _check_quota("chat", user, db)
        assert allowed is True
        assert err is None
```
改为：
```python
        allowed, err_resp, _usage = _check_quota("chat", user, db)
        assert allowed is True
        assert err_resp is None
```

签名 `def test_check_quota_pre_deducts_usage(isolated_models_db):`，删除末尾 `finally: _cleanup_db(...)`。

- [ ] **Step 3: 修改测试三（三元组解包 + 429 断言）**

原始（L177-180）：
```python
        allowed, err = _check_quota("chat", user, db)
        assert allowed is False
        assert err is not None
        assert err.status_code == 429
```
改为：
```python
        allowed, err_resp, _usage = _check_quota("chat", user, db)
        assert allowed is False
        assert err_resp is not None
        assert err_resp.status_code == 429
```

签名改用 `isolated_models_db`，删 `finally` 清理。

- [ ] **Step 4: 修改测试四、五（`test_rate_limit_allows_within_limit`、`test_paid_user_has_higher_rate_limit`）**

仅改函数签名 `(isolated_models_db)` 并删除开头 `models, db_path = _setup_test_db()` 与末尾 `finally: _cleanup_db(models, db_path)`。测试正文（check_rate_limit 循环、幂等语义）不变。

- [ ] **Step 5: 运行单文件测试确认通过**

Run: `cd backend_main && pytest test_security.py -q`
Expected: `6 passed`（含 `_parse_stream_flag` 2 个无 DB 测试 + 有 DB 5 个中的 4 个 + 陈旧修复的 2 个，合计核对：文件共 7 个测试，两个 Pydantic 测试无 DB，5 个 DB 测试全部改造）

实际核对：文件测试列表 = test_is_paid... / test_parse_stream_flag_valid_json / test_parse_stream_flag_invalid_json_returns_false / test_check_quota_pre_deducts_usage / test_check_quota_rejects_when_daily_limit_exceeded / test_chat_request_validates_oversized_query / test_questions_request_validates_count_range / test_rate_limit_allows_within_limit / test_paid_user_has_higher_rate_limit = **9 个测试**。

Run: `cd backend_main && pytest test_security.py -q`
Expected: `9 passed`

- [ ] **Step 6: 提交**

```bash
git add backend_main/test_security.py
git commit -m "test(backend): test_security 改用隔离夹具并修复 _check_quota 三元组解包"
```

---

### Task 3: 修复 test_migration.py 的全局还原（补缺失的还原步骤）

**Files:**
- Modify: `backend_main/test_migration.py:35-58`（第一个测试的 finally 补齐"还原 env + reload"并清理 WAL 衍生文件）
- Modify: `backend_main/test_migration.py:71-`（第二个测试同样处理）

> 背景：`test_migration.py` 的迁移场景要求"先用旧 schema 建表 → 触发 init_db 迁移 → 校验新列"，必须先建旧表再 init，因此**不能使用 Task 1 的 fixture**（它 setup 即 init_db）。本任务改为复用 `test_init_migrations.py` 的 `_restore_original_modules` 模式，在此文件的 finally 补上"还原 env + reload 回原库"，即可消除污染源。

- [ ] **Step 1: 添加还原 helper**

在文件顶部 `sys.path.insert` 之后追加：

```python
def _restore_original_modules(original_db_url):
    """恢复全局 config/models 到原 DATABASE_URL。"""
    import importlib
    if original_db_url is None:
        os.environ.pop("DATABASE_URL", None)
    else:
        os.environ["DATABASE_URL"] = original_db_url
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
```

- [ ] **Step 2: 修改第一个迁移测试——捕获原值 + finally 还原**

在 `test_is_paid_column_added_to_existing_users_table` 内，`db_path` 定义后、L36 `os.environ["DATABASE_URL"] = ...` 之前插入捕获：
```python
    original_db_url = os.environ.get("DATABASE_URL")
```
将原 finally（L51-58）：
```python
    finally:
        try:
            models.engine.dispose()
        except Exception:
            pass
        try:
            os.unlink(db_path)
        except PermissionError:
            pass
```
改为：
```python
    finally:
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass
```

- [ ] **Step 3: 修改第二个迁移测试（L71 起）同样处理**

第二个测试函数同样在覆盖 env 前捕获 `original_db_url = os.environ.get("DATABASE_URL")`，并把 finally 的 dispose/unlink 替换为 `_restore_original_modules(original_db_url)` + 循环 unlink。

- [ ] **Step 4: 运行该文件测试**

Run: `cd backend_main && pytest test_migration.py -q`
Expected: `2 passed`

- [ ] **Step 5: 提交**

```bash
git add backend_main/test_migration.py
git commit -m "test(backend): test_migration 结束时还原全局模块避免污染"
```

---

### Task 4: 全量验证 A2

**Files:** 无（验证）

- [ ] **Step 1: 全量运行**

Run: `cd backend_main && pytest -q`
Expected: `65 passed`（原 55 passed + 10 修复；其中 test_security 2 个陈旧修复、8 个隔离污染修复后均通过。若计数字段略有差异，以 `failed=0` 为准）

- [ ] **Step 2: 顺序敏感性验证（根级在前 + 敏感文件在后）**

Run:
```bash
cd backend_main && pytest test_security.py tests/test_sync_dedup.py tests/test_feedback_api.py tests/test_textbook_proxy.py tests/test_register_dup.py -q
```
Expected: 全部 passed（此前全量因污染必挂的文件，现在根级先跑也不受影响）

- [ ] **Step 3: 重复全量运行一次确认稳定**

Run: `cd backend_main && pytest -q`
Expected: `65 passed`, `0 failed`（两次一致）

- [ ] **Step 4: 提交（无需——Task 已各自提交；本任务是验证门槛）**

---

## Part B：B1 打赏功能

### Task 5: 添加收款码静态资源

**Files:**
- Create: `public/donate/wechat.jpg`
- Create: `public/donate/alipay.jpg`

- [ ] **Step 1: 生成占位收款码图片**

用 GenerateImage 生成两张占位图片（写明"替换为真实收款码"），或直接放置最小占位图。为保证可渲染，先创建最小合法占位图（小尺寸白底+文字）。若 GenerateImage 不可用，使用 SVG 转 JPG 占位。

实际占位方案：直接写入两个极小的合法图片占位文件（内容为占位说明），后续用户替换为真实收款码。README 层面在 `public/donate/README.txt` 注明尺寸建议（≤800×800、<500KB）。

- [ ] **Step 2: 确认 PWA 收录**

`vite-plugin-pwa` 自动 precache `public/` 静态资源，无需配置。验证：`npm run build` 后检查 `dist/donate/wechat.jpg`、`dist/donate/alipay.jpg` 存在。

> 占位图：此处用 `GenerateImage` 生成两张"收款码占位"图。若工具不可用，直接创建空白占位文件并提交，在弹窗 onError 已有降级文案兜底。

---

### Task 6: 创建 DonationDialog 组件

**Files:**
- Create: `src/components/DonationDialog.tsx`

- [ ] **Step 1: 创建组件**

```tsx
import { useState } from 'react';
import { X, Coffee } from 'lucide-react';

interface DonationDialogProps {
  open: boolean;
  onClose: () => void;
}

type PayType = 'wechat' | 'alipay';

const PAY_CHANNELS: { type: PayType; label: string; img: string }[] = [
  { type: 'wechat', label: '微信', img: '/donate/wechat.jpg' },
  { type: 'alipay', label: '支付宝', img: '/donate/alipay.jpg' },
];

export function DonationDialog({ open, onClose }: DonationDialogProps) {
  const [active, setActive] = useState<PayType>('wechat');
  const [imgFailed, setImgFailed] = useState(false);
  if (!open) return null;

  const switchChannel = (type: PayType) => {
    setActive(type);
    setImgFailed(false);
  };
  const channel = PAY_CHANNELS.find((c) => c.type === active)!;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-white dark:bg-gray-900 rounded-3xl p-6 shadow-xl relative"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="打赏支持"
      >
        <button
          onClick={onClose}
          aria-label="关闭"
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <Coffee size={20} className="text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">支持项目</h3>
            <p className="text-xs text-gray-400">给作者买杯咖啡 ☕</p>
          </div>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 leading-relaxed">
          项目公测期间完全免费，所有功能无门槛使用。如果它帮到了你，欢迎扫码打赏，纯属自愿，感谢支持。
        </p>

        <div className="flex gap-2 mb-4">
          {PAY_CHANNELS.map((c) => (
            <button
              key={c.type}
              onClick={() => switchChannel(c.type)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${
                active === c.type
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="aspect-square bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-800 flex items-center justify-center overflow-hidden">
          {imgFailed ? (
            <p className="text-xs text-gray-400 p-4 text-center">收款码加载失败，请稍后再试</p>
          ) : (
            <img
              src={channel.img}
              alt={`${channel.label}收款码`}
              className="w-full h-full object-contain"
              onError={() => setImgFailed(true)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 提交**

```bash
git add src/components/DonationDialog.tsx
git commit -m "feat: 新增打赏弹窗组件 DonationDialog"
```

---

### Task 7: SettingsPage 添加"支持项目"入口卡片

**Files:**
- Modify: `src/pages/SettingsPage.tsx:1`（import DonationDialog + Coffee icon）
- Modify: `src/pages/SettingsPage.tsx:13-20`（新增 donateOpen state）
- Modify: `src/pages/SettingsPage.tsx:260-262`（账户 section 前插入打赏卡片 + 末尾渲染组价）

- [ ] **Step 1: 修改 import**

```tsx
import ... 与现有相同
import { Sparkles, Loader2, User, LogIn, LogOut, Crown, Gift, ArrowLeft, Download, Trash2, Coffee } from 'lucide-react';
import { DonationDialog } from '@/components/DonationDialog';
```

- [ ] **Step 2: 新增 state**

在现有 state 区（`L20` 的 `deleteConfirm` 后）追加：
```tsx
  const [donateOpen, setDonateOpen] = useState(false);
```

- [ ] **Step 3: 在账户 section 之后、`</div>` 之前插入打赏卡片**

在 L260 `</section>` 之后、L261 `</div>` 之前插入：

```tsx
      {/* ========== 支持项目区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <Coffee size={20} className="text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">支持项目</h3>
            <p className="text-xs text-gray-400">项目免费，欢迎自愿打赏</p>
          </div>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
          DayTrack 公测期间完全免费，所有高级功能无门槛开放。如果它帮助了你，欢迎扫码打赏支持作者。
        </p>
        <button
          onClick={() => setDonateOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 text-xs font-bold rounded-xl hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all"
        >
          <Coffee size={14} /> 打赏支持
        </button>
      </section>

      <DonationDialog open={donateOpen} onClose={() => setDonateOpen(false)} />
```

- [ ] **Step 4: 运行 lint 确认**

Run: `npm run lint`
Expected: 0 告警（无 unused import）

- [ ] **Step 5: 提交**

```bash
git add src/pages/SettingsPage.tsx
git commit -m "feat: 设置页新增打赏支持入口"
```

---

### Task 8: DonationDialog 组件测试

**Files:**
- Create: `src/components/__tests__/DonationDialog.test.tsx`

- [ ] **Step 1: 写测试**

参照 `BugFeedbackModal.test.tsx` 的 Modal 惯例（createPortal 到 body，遮罩 `.fixed.inset-0`）：

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DonationDialog } from '@/components/DonationDialog';

describe('DonationDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('open=false 时不渲染', () => {
    const { container } = render(<DonationDialog open={false} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('open=true 时渲染弹窗与文案', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    expect(screen.getByText('支持项目')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('默认展示微信收款码', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    const img = screen.getByAltText('微信收款码');
    expect(img.getAttribute('src')).toBe('/donate/wechat.jpg');
  });

  it('点击支付宝标签切换收款码', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    fireEvent.click(screen.getByText('支付宝'));
    const img = screen.getByAltText('支付宝收款码');
    expect(img.getAttribute('src')).toBe('/donate/alipay.jpg');
  });

  it('图片加载失败时显示降级文案', () => {
    render(<DonationDialog open={true} onClose={() => {}} />);
    const img = screen.getByAltText('微信收款码');
    fireEvent.error(img);
    expect(screen.getByText('收款码加载失败，请稍后再试')).toBeTruthy();
  });

  it('点击遮罩调用 onClose', () => {
    const onClose = vi.fn();
    render(<DonationDialog open={true} onClose={onClose} />);
    const overlay = document.body.querySelector('.fixed.inset-0');
    fireEvent.click(overlay!);
    expect(onClose).toHaveBeenCalled();
  });

  it('点击关闭按钮调用 onClose', () => {
    const onClose = vi.fn();
    render(<DonationDialog open={true} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onClose).toHaveBeenCalled();
  });
});
```

> 注意：遮罩点击测试依赖弹窗不使用 createPortal（本案渲染在组件内根 div），`.fixed.inset-0` 位于渲染容器内，`render` 后 `document.body.querySelector('.fixed.inset-0')` 仍可找到。


- [ ] **Step 2: 运行该测试**

Run: `npm run test -- DonationDialog`
Expected: 7 passed, 0 failed

- [ ] **Step 3: 提交**

```bash
git add src/components/__tests__/DonationDialog.test.tsx
git commit -m "test: DonationDialog 打赏弹窗组件测试"
```

---

### Task 9: 端到端验收

**Files:** 无（验证）

- [ ] **Step 1: 全量前端测试 + lint + 构建**

Run:
```bash
npm run test
npm run lint
npm run build
```
Expected: 全量测试通过（680+7），lint 0 告警，构建成功。

- [ ] **Step 2: 全量后端测试**

Run: `cd backend_main && pytest -q`
Expected: 65 passed, 0 failed

- [ ] **Step 3: 手动验证打赏流程（dev server）**

Run: `npm run dev`，打开设置页，确认"支持项目"卡片存在，点击后弹窗展示微信/支付宝收款码，切换可用，关闭正常。

---

## 验收清单

- [ ] `cd backend_main && pytest -q` → 65 passed / 0 failed
- [ ] `pytest test_security.py tests/test_sync_dedup.py tests/test_feedback_api.py tests/test_textbook_proxy.py tests/test_register_dup.py -q` 全绿（顺序无关）
- [ ] `npm run test` → 680+ 通过（新增 DonationDialog 7 个）
- [ ] `npm run lint` → 0 告警
- [ ] `npm run build` → 成功且 dist/donate/*.jpg 存在
- [ ] 设置页可见"支持项目"卡片，弹窗可用