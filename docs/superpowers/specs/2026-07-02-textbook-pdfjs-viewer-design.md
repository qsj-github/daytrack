# 教材学习 PDF 阅读器集成 PDF.js 官方 Viewer 设计文档

**日期**: 2026-07-02
**状态**: 待审查
**作者**: brainstorming session

## 一、背景与动机

### 1.1 现状

教材学习模块当前使用**自封装的 `PdfViewerPanel`**（基于 `pdfjs-dist` + canvas 渲染）：

- 文件：[src/components/PdfViewerPanel.tsx](file:///f:/demo/project/DayTrack/src/components/PdfViewerPanel.tsx)
- 功能：翻页、缩放、适应宽度/页面、键盘导航
- 代码量：~297 行
- 依赖：`pdfjs-dist ^4.0.379`（已在项目中）

### 1.2 痛点

1. **功能缺失**：无书签面板、无缩略图、无全文搜索、无打印、无下载
2. **维护成本高**：需自己维护高 DPI 渲染、Range 请求、worker 配置、页面缓存等底层细节
3. **加载问题**：47MB 扫描版 PDF 在 dev server 上流式读取报 `ERR_ABORTED`，内嵌浏览器渲染失败
4. **章节跳转不准**：扫描版 PDF 无书签，页码映射靠 OCR + 估算（虽已用 MinerU 改善，但 6.2 节后仍需估算）

### 1.3 用户诉求

> "不要太复杂，能用上现成的、成熟的市场方案就优先考虑，不要重复造轮子从零开始弄"

## 二、方案对比与选型

### 2.1 候选方案

| 方案 | 描述 | 集成方式 |
|------|------|---------|
| **A. PDF.js 官方 Viewer** | Mozilla 维护的完整 PDF 阅读器应用 | 下载预构建包，iframe 嵌入 |
| **B. @react-pdf-viewer** | React 生态最成熟的 PDF 阅读器组件库 | npm 安装，React 组件 |
| **C. 优化现有自封装** | 在 PdfViewerPanel 基础上补功能 | 手动开发 |
| **D. 商业方案 (PSPDFKit)** | 企业级 PDF SDK，功能最全 | SDK 集成，年付费 |

### 2.2 详细对比

| 维度 | A. PDF.js Viewer | B. @react-pdf-viewer | C. 优化自封装 | D. PSPDFKit |
|------|------------------|---------------------|--------------|-------------|
| **集成成本** | 极低（下载+iframe） | 低（npm+组件） | 中高（自己写功能） | 中（SDK集成） |
| **功能完整度** | ★★★★★ | ★★★★ | ★★（当前） | ★★★★★ |
| **维护成本** | 零（Mozilla 维护） | 低（社区维护） | 高（自己维护） | 零（付费） |
| **新增依赖** | 无（复用 pdfjs-dist） | +~500KB bundle | 无 | 大（SDK体积） |
| **章节联动** | URL hash `#page=N` | API 调用 | 现有 | API |
| **书签/大纲** | ✓ 内置 | ✓ 插件 | ✗ 需自研 | ✓ |
| **缩略图** | ✓ 内置 | ✓ 插件 | ✗ 需自研 | ✓ |
| **全文搜索** | ✓ 内置 | ✓ 插件 | ✗ 需自研 | ✓ |
| **打印/下载** | ✓ 内置 | ✓ 插件 | ✗ 需自研 | ✓ |
| **批注/划线** | ✓ 内置（基础） | ✗（需付费版） | ✗ 需自研 | ✓ |
| **深色模式** | ✓ 内置 | ✓ | ✗ 需自研 | ✓ |
| **样式定制性** | 低（iframe） | 高（React 组件） | 最高 | 中 |
| **费用** | 免费（Apache 2.0） | 免费（MIT） | 免费 | 付费（年费高） |
| **Bundle 体积影响** | 0（资源放 public/） | +~500KB | 0 | +数 MB |

### 2.3 选型决策：方案 A（PDF.js 官方 Viewer）

**核心理由**：

1. **零新增依赖**：项目已用 `pdfjs-dist`，viewer 资源作为静态文件部署到 `public/`，不进 bundle
2. **零维护成本**：viewer.html 由 Mozilla 维护，功能成熟稳定（就是 Mozilla 在线 PDF 阅读器同款）
3. **功能完整**：书签、缩略图、搜索、打印、下载、深色模式全部内置，无需写一行代码
4. **符合用户诉求**：最符合"不复杂、用现成、不造轮子"的要求
5. **章节联动简单**：URL hash `#page=N` 即可跳转，与现有 `getNodePdfLocation` 无缝对接

**取舍**：

- **样式定制性低**：iframe 内的 viewer 样式难以深度定制（但自带深色模式、中文界面，考研学习场景够用）
- **viewer ↔ React 通信受限**：单向跳转（React → viewer），无法监听 viewer 内翻页事件（但阅读计时器在 React 层独立运行，不依赖此通信）

### 2.4 关键验证

通过 `LS` 检查 `node_modules/pdfjs-dist/` 发现：**npm 包不含完整 viewer.html**，只有 viewer 组件库（`pdf_viewer.mjs`）。完整 viewer 应用需从 [PDF.js GitHub releases](https://github.com/mozilla/pdf.js/releases) 下载预构建包（`pdfjs-4.x.x-dist.zip`），解压后含 `web/viewer.html`、`web/viewer.js`、`build/pdf.worker.js` 等完整资源。

## 三、设计详述

### 3.1 架构

```
┌─ TextbookPage ──────────────────────────────────────────┐
│  ┌─ ChapterTree ───┐  ┌─ TextbookReader ──────────────┐ │
│  │ 第1章 绪论      │  │ 顶部: 上一节 | 标题 | 下一节  │ │
│  │  ├1.1 概念←点击 │  ├──────────────────────────────┤ │
│  │  └1.2 算法      │  │ <iframe>                     │ │
│  │ 第2章 线性表    │  │  src=pdfjs-viewer/web/        │ │
│  │  ├2.1 定义      │  │       viewer.html            │ │
│  │  └2.2 顺序存储  │  │       ?file=数据结构.pdf      │ │
│  │ ...             │  │       #page=12  ←章节联动    │ │
│  └─────────────────┘  │  (内置: 工具栏/书签/搜索/缩略图) │
│                       ├──────────────────────────────┤ │
│                       │ 底部: 问答 | 资料 | 练习      │ │
│                       └──────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

### 3.2 核心组件

#### 3.2.1 PDF.js Viewer 资源（自托管）

- 下载 `pdfjs-4.x.x-dist.zip`（与项目 `pdfjs-dist ^4.0.379` 版本对齐）
- 解压到 `public/pdfjs-viewer/`，目录结构：
  ```
  public/pdfjs-viewer/
  ├── web/
  │   ├── viewer.html       ← 入口
  │   ├── viewer.js
  │   ├── viewer.css
  │   ├── images/           ← 工具栏图标
  │   └── locale/           ← 多语言（含中文）
  └── build/
      ├── pdf.worker.js     ← PDF 解析 worker
      └── pdf.js            ← PDF 渲染核心
  ```
- 同源部署，无跨域问题
- `.gitignore` 排除（体积大，部署时由 CI 或手动放置）

#### 3.2.2 TextbookReader 简化

**移除**：
- `PdfViewerPanel` 的 import（组件文件保留，资料详情页仍用）
- 自封装的工具栏、canvas 渲染逻辑

**替换为 iframe**：

```tsx
// src/components/textbook/TextbookReader.tsx
const viewerSrc = `/pdfjs-viewer/web/viewer.html?file=${encodeURIComponent(pdfUrl)}#page=${targetPage ?? 1}&zoom=auto`;

<iframe
  src={viewerSrc}
  className="w-full h-full border-0"
  title="教材阅读器"
  allow="fullscreen"
/>
```

**保留**：
- 阅读计时器（`setInterval` + `markAsReading`）
- 进度标记（`markAsCompletedIfEligible`）
- 上/下章导航
- 底部操作栏（本节问答、本节资料、练习本章题目）
- 章节联动（`getNodePdfLocation` + `getPdfUrlByIndex`）

#### 3.2.3 章节联动机制

**单向跳转**（React → viewer）：

```
用户点击左侧章节树
  ↓
useTextbookStore.setActiveNodeId(nodeId)
  ↓
getNodePdfLocation(nodeId) → { pdfIndex: 0, page: 12 }
  ↓
getPdfUrlByIndex(0) → "/data/textbooks/数据结构.pdf"
  ↓
viewerSrc = `/pdfjs-viewer/web/viewer.html?file=...#page=12`
  ↓
iframe src 更新 → PDF.js viewer 加载并跳到第 12 页
```

**URL hash 参数**：
- `#page=N`：跳转到第 N 页（1-based）
- `&zoom=auto`：自动适应宽度
- `&pagemode=thumbs`：默认显示缩略图侧边栏（可选）
- `&search=keyword`：打开时自动搜索关键词（可选，未来扩展）

### 3.3 数据流

```
┌─ 数据层 ─────────────────────────────────────────────┐
│  ds_pdf_page_map.json                                │
│  ├─ pdfFiles: [{ file: "数据结构.pdf" }]             │
│  ├─ chapterPageMap: { "1": { page: 1 }, ... }       │
│  └─ sectionPageMap: { "1.1": { page: 1 }, ... }     │
└──────────────────────────────────────────────────────┘
                         │
┌─ 查询层 ─────────────────────────────────────────────┐
│  getNodePdfLocation(nodeId)                          │
│    → { pdfIndex: 0, page: 12 }                       │
│  getPdfUrlByIndex(pdfIndex)                          │
│    → "/data/textbooks/数据结构.pdf"                  │
└──────────────────────────────────────────────────────┘
                         │
┌─ 视图层 ──────────────────────────────────────────────┐
│  TextbookReader                                      │
│    pdfLocation = getNodePdfLocation(nodeId)          │
│    pdfUrl = getPdfUrlByIndex(pdfLocation.pdfIndex)   │
│    viewerSrc = `/pdfjs-viewer/...#page=${page}`      │
│    <iframe src={viewerSrc} />                        │
└──────────────────────────────────────────────────────┘
                         │
┌─ 运行时 ──────────────────────────────────────────────┐
│  PDF.js Viewer (iframe 内)                           │
│    ├─ 加载 PDF 文件                                  │
│    ├─ 跳转到 #page 指定页                            │
│    ├─ 用户翻页/缩放/搜索（viewer 内部状态）          │
│    └─ 用户离开 → React 卸载 iframe → 标记完成        │
└──────────────────────────────────────────────────────┘
```

### 3.4 错误处理

| 场景 | 处理 |
|------|------|
| viewer 资源缺失（404） | iframe 显示浏览器默认 404 页，提示运维检查 `public/pdfjs-viewer/` |
| PDF 文件缺失 | PDF.js viewer 自带错误提示（"PDF 加载失败"） |
| 大文件加载慢 | viewer 自带 loading 进度条 |
| 章节页码越界 | viewer 自动跳到最后一页，不报错 |

**不做的事**（YAGNI）：
- 不自定义错误页（viewer 自带够用）
- 不实现 viewer 健康检查（用户看到错误会反馈）

### 3.5 多 PDF 文件支持

教材分上下册时：
- `ds_pdf_page_map.json` 的 `pdfFiles` 数组配置多个 PDF
- 每个章节记录 `pdfIndex`，`getPdfUrlByIndex(pdfIndex)` 返回对应 PDF URL
- iframe src 根据当前章节的 `pdfIndex` 动态切换 PDF 文件
- 切换章节时若跨 PDF，iframe 重新加载新 PDF

## 四、测试策略

### 4.1 TextbookReader 单元测试

- **Mock iframe**：用 `data-testid="pdf-iframe"` + `data-src` 属性捕获 src
- **测试用例**：
  1. 未选章节时显示引导提示
  2. 选中章节时 iframe src 包含正确的 pdfUrl 和 #page
  3. 章节切换时 iframe src 更新（page 变化）
  4. 卸载时触发 markAsCompletedIfEligible（保留现有测试）
  5. 底部练习按钮禁用状态（保留现有测试）
  6. 本节资料抽屉（保留现有测试）
  7. 上/下章导航（保留现有测试）

### 4.2 不测试的部分

- **PDF.js viewer 内部**：由 Mozilla 维护，非项目责任
- **iframe 跨域通信**：未使用（单向 URL hash 跳转）
- **PDF 文件加载**：viewer 自带错误处理

### 4.3 手动验收

- 浏览器打开 `/textbook`，选择章节，验证：
  - PDF 加载成功
  - 跳转到正确页码
  - 工具栏功能正常（翻页、缩放、搜索）
  - 侧边栏缩略图显示
  - 深色模式切换
  - 章节切换时 PDF 跟随跳转

## 五、文件改动清单

| 文件 | 改动类型 | 说明 |
|------|---------|------|
| `public/pdfjs-viewer/` | 新增 | 下载 PDF.js 预构建包解压到此（gitignore） |
| `.gitignore` | 修改 | 新增 `public/pdfjs-viewer/` 排除规则 |
| `src/components/textbook/TextbookReader.tsx` | 修改 | 替换 PdfViewerPanel 为 iframe |
| `src/components/textbook/__tests__/TextbookReader.test.tsx` | 修改 | 更新 mock（iframe 替代 PdfViewerPanel） |
| `src/components/PdfViewerPanel.tsx` | 保留不动 | 资料详情页仍使用 |
| `src/data/textbook/chapterTree.ts` | 保留不动 | 章节查询逻辑不变 |
| `src/data/textbook/ds_pdf_page_map.json` | 保留不动 | 页码映射不变 |
| `scripts/build_pdf_page_map.py` | 保留不动 | 映射构建工具不变 |

## 六、实施计划

### 阶段 1：部署 PDF.js Viewer 资源

**任务**：
1. 下载 `pdfjs-4.x.x-dist.zip`（版本与项目 `pdfjs-dist` 对齐，查 package.json 确认）
2. 解压到 `public/pdfjs-viewer/`
3. 验证 `http://localhost:5173/pdfjs-viewer/web/viewer.html` 可访问
4. 添加 `.gitignore` 排除规则

**验证**：
- 浏览器直接访问 viewer.html 能打开空 viewer
- 用 `?file=test.pdf` 参数能加载 PDF

### 阶段 2：重构 TextbookReader

**任务**：
1. 移除 `PdfViewerPanel` import
2. 添加 iframe 渲染逻辑（src 由 pdfUrl + targetPage 拼接）
3. 保留阅读计时器、进度标记、上/下章导航、底部操作栏
4. 保留章节联动逻辑（`getNodePdfLocation` + `getPdfUrlByIndex`）

**验证**：
- `npm run lint` 0 errors
- `npx tsc --noEmit` 0 errors
- `npx vitest run src/components/textbook/__tests__/TextbookReader.test.tsx` 全部通过

### 阶段 3：更新测试

**任务**：
1. Mock 从 `PdfViewerPanel` 改为 iframe（`data-testid="pdf-iframe"`）
2. 断言 iframe 的 src 包含正确的 pdfUrl 和 `#page=N`
3. 保留其他测试用例（卸载标记、练习按钮、资料抽屉、上下章导航）

**验证**：
- 7 个测试用例全部通过

### 阶段 4：端到端验收

**任务**：
1. 启动前端 dev server
2. 浏览器打开 `/textbook`
3. 选择不同章节，验证 PDF 跳转正确
4. 测试 viewer 工具栏功能（翻页、缩放、搜索、缩略图、深色模式）
5. 测试章节切换时 PDF 跟随跳转

**验证**：
- 所有功能正常
- 无浏览器控制台错误

## 七、风险与缓解

| 风险 | 影响 | 缓解 |
|------|------|------|
| PDF.js viewer 版本与 pdfjs-dist 不一致 | worker 加载失败 | 下载时严格对齐版本号 |
| 大文件（47MB）首次加载慢 | 用户体验差 | viewer 自带进度条；生产环境用 CDN 加速 |
| iframe 在某些内嵌环境受限 | 无法显示 | 提供降级链接（新窗口打开 viewer） |
| viewer 资源被 gitignore 排除 | 新环境缺资源 | README 文档说明部署步骤；CI 脚本自动下载 |

## 八、不做的事（YAGNI）

- **不定制 viewer 样式**：自带深色模式、中文界面够用
- **不实现 viewer ↔ React 双向通信**：单向跳转够用，阅读计时器独立运行
- **不实现批注/划线**：考研刷题场景不需要，YAGNI
- **不实现 PDF 全文索引搜索**：viewer 自带的够用
- **不实现页码反向同步**：viewer 内翻页不回传 React，避免复杂度
- **不删除 PdfViewerPanel**：资料详情页仍使用，避免影响其他功能
- **不实现 viewer 健康检查**：用户看到错误会反馈，过度设计
