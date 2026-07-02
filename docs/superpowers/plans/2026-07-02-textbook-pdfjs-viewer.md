# 教材学习 PDF.js 官方 Viewer 集成实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 PDF.js 官方 Viewer（iframe 嵌入）替换教材学习模块中自封装的 PdfViewerPanel，获得书签/缩略图/搜索/打印等完整功能，零新增 bundle 依赖。

**Architecture:** 从 PDF.js GitHub release 下载预构建包到 `public/pdfjs-viewer/`，TextbookReader 用 `<iframe src="/pdfjs-viewer/web/viewer.html?file=<pdfUrl>#page=<N>">` 嵌入。章节联动通过 URL hash 单向跳转，阅读计时器/进度标记保留在 React 层独立运行。

**Tech Stack:** PDF.js 4.x（预构建包，自托管）、React 18 iframe、Vite static serving

**Spec:** [docs/superpowers/specs/2026-07-02-textbook-pdfjs-viewer-design.md](file:///f:/demo/project/DayTrack/docs/superpowers/specs/2026-07-02-textbook-pdfjs-viewer-design.md)

---

## 文件结构

| 文件 | 责任 | 改动类型 |
|------|------|---------|
| `public/pdfjs-viewer/` | PDF.js 预构建资源（viewer.html/js/css、worker、locale、images） | 新增（gitignore） |
| `.gitignore` | 新增 `public/pdfjs-viewer/` 排除规则 | 修改 |
| `src/components/textbook/TextbookReader.tsx` | 移除 PdfViewerPanel，改为 iframe 渲染 | 修改 |
| `src/components/textbook/__tests__/TextbookReader.test.tsx` | mock 从 PdfViewerPanel 改为 iframe，更新断言 | 修改 |
| `src/components/PdfViewerPanel.tsx` | 保留不动（资料详情页仍用） | 不改 |
| `src/data/textbook/chapterTree.ts` | 保留不动（章节查询逻辑不变） | 不改 |

---

## Task 1: 下载并部署 PDF.js Viewer 资源

**Files:**
- Create: `public/pdfjs-viewer/` （整个目录）
- Modify: `.gitignore`

- [ ] **Step 1: 确认 pdfjs-dist 精确版本**

Run:
```bash
node -e "console.log(require('pdfjs-dist/package.json').version)"
```

Expected: 输出类似 `4.x.x`，记录此版本号用于下载对应的 release。

- [ ] **Step 2: 下载 PDF.js 预构建包**

从 https://github.com/mozilla/pdf.js/releases 下载与 Step 1 版本最接近的 `pdfjs-4.x.x-dist.zip`。

如果是 4.x 版本，用以下命令下载（以 4.0.379 为例，实际替换为 Step 1 的版本）：

```bash
# 在项目根目录执行
curl -L -o pdfjs-dist.zip https://github.com/mozilla/pdf.js/releases/download/v4.0.379/pdfjs-4.0.379-dist.zip
```

Expected: 下载 `pdfjs-dist.zip` 到项目根目录。

- [ ] **Step 3: 解压到 public/pdfjs-viewer/**

```bash
mkdir -p public/pdfjs-viewer
unzip pdfjs-dist.zip -d public/pdfjs-viewer/
rm pdfjs-dist.zip
```

Expected: `public/pdfjs-viewer/` 目录包含：
- `web/viewer.html`
- `web/viewer.js` / `viewer.css`
- `web/images/`（工具栏图标）
- `web/locale/`（多语言，含中文）
- `build/pdf.worker.js`
- `build/pdf.js`
- `LICENSE`

- [ ] **Step 4: 验证 viewer.html 可访问**

启动 dev server（若未启动）：

```bash
npm run dev
```

浏览器访问 `http://localhost:5173/pdfjs-viewer/web/viewer.html`

Expected: 看到 PDF.js viewer 界面（空状态或错误提示 "Missing PDF file" 均正常，说明 viewer 加载成功）。

- [ ] **Step 5: 验证带 PDF 文件参数可加载**

浏览器访问：
```
http://localhost:5173/pdfjs-viewer/web/viewer.html?file=/data/textbooks/test.pdf
```

Expected: viewer 加载并显示 test.pdf 内容（test.pdf 已存在于 public/data/textbooks/）。

- [ ] **Step 6: 添加 .gitignore 排除规则**

Modify: `.gitignore`

在文件末尾追加：

```gitignore

# PDF.js viewer 资源（体积大，部署时由 CI 或手动放置）
public/pdfjs-viewer/
```

- [ ] **Step 7: 提交 .gitignore 改动**

```bash
git add .gitignore
git commit -m "chore: gitignore PDF.js viewer 资源目录"
```

---

## Task 2: 重构 TextbookReader 用 iframe 替换 PdfViewerPanel

**Files:**
- Modify: `src/components/textbook/TextbookReader.tsx`

- [ ] **Step 1: 移除 PdfViewerPanel import，改用 iframe**

Modify: `src/components/textbook/TextbookReader.tsx`

将第 6 行的 import：
```tsx
import { PdfViewerPanel } from '@/components/PdfViewerPanel';
```
**删除**（整行移除，后续不再使用）。

- [ ] **Step 2: 构造 viewer src 并替换 PdfViewerPanel 为 iframe**

Modify: `src/components/textbook/TextbookReader.tsx`

在 `const targetPage = pdfLocation?.page;`（第 29 行）之后，新增 viewer src 构造：

```tsx
  // PDF.js 官方 viewer 的 iframe src（章节联动通过 #page=N 实现）
  const viewerSrc = `/pdfjs-viewer/web/viewer.html?file=${encodeURIComponent(pdfUrl)}#page=${targetPage ?? 1}&zoom=auto`;
```

然后将 JSX 中的 PdfViewerPanel（第 130-135 行）：

```tsx
        <PdfViewerPanel
          url={pdfUrl}
          page={targetPage}
          className="h-full"
        />
```

替换为：

```tsx
        <iframe
          src={viewerSrc}
          className="w-full h-full border-0"
          title="教材阅读器"
          allow="fullscreen"
        />
```

- [ ] **Step 3: 验证 tsc 类型检查通过**

Run:
```bash
npx tsc --noEmit
```

Expected: 无错误输出（exit code 0）。

- [ ] **Step 4: 验证 lint 通过**

Run:
```bash
npm run lint
```

Expected: 无错误（exit code 0）。若报 `pdfUrl` 未使用，说明 Step 2 替换有误，检查 viewerSrc 是否引用了 pdfUrl。

- [ ] **Step 5: 提交改动**

```bash
git add src/components/textbook/TextbookReader.tsx
git commit -m "refactor(textbook): 用 PDF.js 官方 viewer iframe 替换自封装 PdfViewerPanel"
```

---

## Task 3: 更新 TextbookReader 测试

**Files:**
- Modify: `src/components/textbook/__tests__/TextbookReader.test.tsx`

- [ ] **Step 1: 移除 PdfViewerPanel mock，更新断言**

Modify: `src/components/textbook/__tests__/TextbookReader.test.tsx`

将第 6-13 行的 PdfViewerPanel mock：
```tsx
// mock PdfViewerPanel（避免加载真实 PDF）
vi.mock('@/components/PdfViewerPanel', () => ({
  PdfViewerPanel: ({ url, page }: { url: string; page?: number }) => (
    <div data-testid="pdf-viewer" data-url={url} data-page={page ?? 'none'}>
      PDF Viewer Mock
    </div>
  ),
}));
```

**整段删除**（TextbookReader 不再 import PdfViewerPanel，无需 mock）。

- [ ] **Step 2: 更新"选中章节时渲染 PDF 查看器"测试断言**

Modify: `src/components/textbook/__tests__/TextbookReader.test.tsx`

将第 86-98 行的测试用例：

```tsx
  it('选中章节时渲染 PDF 查看器', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      const viewer = container.querySelector('[data-testid="pdf-viewer"]');
      expect(viewer).toBeTruthy();
    });
    const viewer = container.querySelector('[data-testid="pdf-viewer"]') as HTMLElement;
    expect(viewer.dataset.url).toBe('/data/textbooks/数据结构.pdf');
    expect(viewer.dataset.page).toBe('1');
  });
```

替换为（断言 iframe 的 src 包含 viewer.html + pdfUrl + #page）：

```tsx
  it('选中章节时渲染 PDF iframe 且 src 包含正确页码', async () => {
    const { container } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe');
      expect(iframe).toBeTruthy();
    });
    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.src).toContain('/pdfjs-viewer/web/viewer.html');
    expect(iframe.src).toContain(encodeURIComponent('/data/textbooks/数据结构.pdf'));
    expect(iframe.src).toContain('#page=1');
  });
```

- [ ] **Step 3: 更新"章节切换时 PDF 页码跟随变化"测试断言**

Modify: `src/components/textbook/__tests__/TextbookReader.test.tsx`

将第 100-118 行的测试用例：

```tsx
  it('章节切换时 PDF 页码跟随变化', async () => {
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-testid="pdf-viewer"]')).toBeTruthy();
    });

    // 切到 1.2 节，页码应变为 6
    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      const viewer = container.querySelector('[data-testid="pdf-viewer"]') as HTMLElement;
      expect(viewer.dataset.page).toBe('6');
    });
  });
```

替换为：

```tsx
  it('章节切换时 iframe src 的页码跟随变化', async () => {
    const { container, rerender } = render(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.1-concept" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      expect(container.querySelector('iframe')).toBeTruthy();
    });

    // 切到 1.2 节，页码应变为 6
    rerender(
      <TextbookReader subject="wangdao-structures" nodeId="ds-1.2-types" onPractice={vi.fn()} onQA={vi.fn()} />,
    );

    await waitFor(() => {
      const iframe = container.querySelector('iframe') as HTMLIFrameElement;
      expect(iframe.src).toContain('#page=6');
    });
  });
```

- [ ] **Step 4: 更新其余测试中的 waitFor 选择器**

Modify: `src/components/textbook/__tests__/TextbookReader.test.tsx`

文件中还有 3 处 `container.querySelector('[data-testid="pdf-viewer"]')`（在"卸载时标记完成"、"练习按钮禁用"、"本节资料抽屉"、"上/下章导航"测试中）。将这些选择器全部替换为 `container.querySelector('iframe')`。

具体替换（用 `replace_all` 语义）：
- `container.querySelector('[data-testid="pdf-viewer"]')` → `container.querySelector('iframe')`

涉及行：第 160、177、200 行（行号会随前面的修改变动，按文本匹配替换）。

- [ ] **Step 5: 运行测试验证全部通过**

Run:
```bash
npx vitest run src/components/textbook/__tests__/TextbookReader.test.tsx
```

Expected: 7 个测试全部通过（7 passed）。

若有失败，检查：
- iframe mock 是否正确（TextbookReader 现在直接渲染 `<iframe>`，无需 mock）
- src 断言是否用了 `encodeURIComponent`（数据结构.pdf 含中文）

- [ ] **Step 6: 提交测试改动**

```bash
git add src/components/textbook/__tests__/TextbookReader.test.tsx
git commit -m "test(textbook): 更新 TextbookReader 测试适配 iframe 方案"
```

---

## Task 4: 全量验证与端到端验收

**Files:**
- 无文件改动，仅验证

- [ ] **Step 1: 全量类型检查**

Run:
```bash
npx tsc --noEmit
```

Expected: 无错误（exit code 0）。

- [ ] **Step 2: 全量 lint 检查**

Run:
```bash
npm run lint
```

Expected: 无错误，0 warnings（exit code 0）。

- [ ] **Step 3: 全量测试**

Run:
```bash
npm run test
```

Expected: 所有测试通过（含 TextbookReader 7 个 + 其他现有测试）。

- [ ] **Step 4: 启动前端 dev server（若未启动）**

Run:
```bash
npm run dev
```

Expected: Vite dev server 在 http://localhost:5173 启动。

- [ ] **Step 5: 浏览器端到端验收**

访问 `http://localhost:5173/textbook`（若需登录：admin / admin123）。

验收清单：
1. 页面加载，左侧章节树显示，右侧 PDF.js viewer 加载《数据结构》PDF
2. 点击左侧"1.1 数据结构的基本概念"，PDF 跳到第 1 页
3. 点击左侧"2.1 线性表的定义"，PDF 跳到第 12 页
4. viewer 工具栏功能正常：翻页按钮、缩放、页码输入
5. viewer 侧边栏缩略图可打开/关闭
6. Ctrl+F 全文搜索可用
7. 深色模式切换正常
8. 上一节/下一节按钮切换章节，PDF 跟随跳转
9. 浏览器控制台无错误

- [ ] **Step 6: 验收通过，无需提交（本任务无文件改动）**

若验收发现问题，回到对应 Task 修复。全部通过则实施完成。

---

## Self-Review

### Spec 覆盖检查

| Spec 要求 | 对应 Task |
|----------|----------|
| 下载 PDF.js 预构建包到 public/pdfjs-viewer/ | Task 1 Step 2-3 |
| .gitignore 排除 viewer 资源 | Task 1 Step 6 |
| TextbookReader 用 iframe 替换 PdfViewerPanel | Task 2 Step 1-2 |
| 章节联动通过 #page=N | Task 2 Step 2（viewerSrc 构造） |
| 保留阅读计时器/进度标记 | Task 2 不改动这部分逻辑 |
| 更新测试 mock iframe | Task 3 Step 1-4 |
| 7 个测试用例通过 | Task 3 Step 5 |
| 端到端验收 | Task 4 Step 5 |
| PdfViewerPanel.tsx 保留不动 | 文件结构表明确标注"不改" |
| chapterTree.ts 保留不动 | 文件结构表明确标注"不改" |

无遗漏。

### 占位符扫描

- 无 TBD/TODO
- 无"适当错误处理"等模糊描述
- 所有代码块均为完整可执行代码

### 类型一致性

- `viewerSrc` 在 Task 2 Step 2 定义，测试在 Task 3 引用 `iframe.src`（HTMLIFrameElement 标准属性，一致）
- `getNodePdfLocation` / `getPdfUrlByIndex` 在 chapterTree.ts 已定义，Task 2 不改动

无类型不一致。

---

## 执行交接

**Plan complete and saved to `docs/superpowers/plans/2026-07-02-textbook-pdfjs-viewer.md`. Two execution options:**

**1. Subagent-Driven (recommended)** - 每个 Task 派发独立 subagent，Task 间审查，快速迭代

**2. Inline Execution** - 在当前会话顺序执行，带检查点审查
