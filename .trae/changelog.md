# Changelog

## [2026-06-22 13:20] 修改批次 11 — 全局 $\command$ 断裂修复（286 处）

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `scripts/fix-command-frag.cjs` | 新增 | 批量修复 `$\\command$` 断裂的自动化脚本 |
| `scripts/scan-times-frag.cjs` | 新增 | 扫描 `$\command$` 孤岛的分析工具 |
| `2009-2025 年 17 个 _exam.json` | 修改 | 全局修复 286 处 `$\times$` / `$\cdot$` / `$\approx$` 等断裂 |

### 问题根因
LaTeX 命令 `\times`, `\cdot`, `\approx` 等被独立的 `$` 包裹（如 `$8$\times$2$`），在原始文本中 `$\command$` 形成一个自封闭的数学区域。这种方式导致：
- `renderMathHtml` 中 `$$...$$` 双美元提取 → `$` 打碎结构
- `\frac{}{}` 等需要连续上下文的命令被 `$` 中断，无法正确渲染
- 最终表现为 `%%FORMULA_N_D%%` 占位符泄漏

### 修复统计

| 命令 | 修复次数 | 说明 |
|------|---------|------|
| `$\times$` | **232** | 最普遍的乘号，占 81% |
| `$\cdot$` | **40** | 点乘 + 省略号 |
| `$\approx$` | **4** | 约等于号 |
| `$\geq$` / `$\leq$` / `$\neq$` 等 | **10** | 其他关系符号 |
| **总计** | **286** | |

### 按年份分布
| 年份 | 修复次数 | 典型场景 |
|------|---------|---------|
| 2009 | 23 | `$\frac{4K [$\times$] 8}$` |
| 2010 | 37 | M 行 RAM 配置表达式 |
| 2011 | 6 | 时钟周期计算 |
| 2012 | 14 | 含已修的 Q47 |
| 2013 | 31 | 哈夫曼树 + 浮点数 |
| 2014 | 13 | 存储带宽计算 |
| 2015 | 12 | 磁盘/内存 |
| 2016 | 16 | 网络带宽 |
| 2017 | 12 | 页表 + 网络 |
| 2018 | 25 | 存储 + Cache |
| 2019 | 19 | 总线带宽 |
| 2020 | 7 | 网络/内存 |
| 2021 | 3 | 芯片配置 |
| 2022 | 45 | **含 Q47 answer + explanation** |
| 2023 | 18 | 二叉树 + 网络 |
| 2024 | 5 | 进程调度 |
| 2025 | 0 | 无问题 |

### 修复效果（Post-fix 验证）
- `scripts/scan-times-frag.cjs`：扫描结果为 **0 处** ✅
- `npx vite build`：**构建成功** ✅
- 2022 Q47 answer+explanation 已从 `%%FORMULA%%` 泄漏修复为正常渲染 ✅

## [2026-06-22 13:05] 修改批次 10 — 2023 Q5 解析图片错位修复

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/data/questions/2023年计算机统考真题及解析_exam.json` | 修改 | Q5：将 `img_q5_2.jpg` 从 `relatedImages` 移除，替换为解析文本中的 `<img>` 标签 |

### 根因
Q5 题干引用"树形如右图所示"（1 张图），但 `relatedImages` 有 2 张图片：
- `img_q5_1.jpg` (5KB) = 题干树图 → 保留在 `relatedImages`
- `img_q5_2.jpg` (50KB) = 解析逐步构建图 → 误入 `relatedImages`，导致渲染在题目区域

### 修复
- `img_q5_2.jpg` 从 `relatedImages` 移除
- 在解析文本末尾追加 `<img>` 标签，使图片通过解析自身渲染
- 采用与批次 7 相同的方案：`<div style="text-align:center"><img src="..." style="max-width:80%"/></div>`

### 类似问题排查结果
扫描全部 17 个真题文件（798 题），`relatedImages` 存在但题干/解析均无 `<img>` 标签的情况：

| 分类 | 数量 | 说明 |
|------|------|------|
| 合理（题干文字引用） | **21 题** | 题干以"如题X图""如下图所示"文字引用图片，通过 relatedImages 渲染 ✓ |
| **可疑（选择题多图）** | **1 题** | 2022 Q006：3 张图（choice 类型，可能含解析图）⚠️ |
| 综合题多图 | 7 题 | 综合大题可能有多个子题图，需原卷核实 |

### 2022 Q006 详情
```
类型: choice
题干: "对于无向图 G= (V, E)，下列选项中，正确的是()"
relatedImages: 3 张图 (img_q6_1.jpg, img_q6_2.jpg, img_q6_3.jpg)
题干/解析均无 <img> 标签
```
选择题最多需要 1 张题干图，3 张图明显异常，建议核实原卷后修复。

### 诊断工具链

| 工具 | 路径 | 用途 |
|------|------|------|
| `validate-exams-full.cjs` | `scripts/` | 11项全量格式校验（HTTP上报 debug server） |
| `analyze-issues.cjs` | `scripts/` | 本地轻量分析（JSON输出） |
| `fix-2012-images.cjs` | `scripts/` | 2012 图片修复 |
| `fix-latex-frag.cjs` | `scripts/` | 全局 `$` 断裂修复 |
| `diagnose-explanation-images.cjs` | `scripts/` | 解析图片错位诊断 |
| `check-latex-frag.cjs` | `scripts/` | `$` 断裂快速扫描 |

### 校验覆盖 （798 题 × 17 文件）

| # | 规则 | 结果 | 标准 |
|---|------|------|------|
| R1 | LaTeX `$` 断裂 | ✅ 0 | `\mathrm`/`\mathbf` 等命令不得被 `$` 分割 |
| R2 | 代码围栏 ` ``` ` 配对 | ✅ 0 | 开闭数量相等 |
| R3 | HTML 标签配对 | ✅ 0 | `<table>/<tr>/<td>/<div>/<pre>` 全部闭合 |
| R4 | 图片路径有效性 | ✅ 0 | relatedImages + `<img src>` 指向文件全部存在 |
| R5 | 选项前缀 A./B./C./D. | ✅ 0 | 每题4选项，顺序正确 |
| R6 | 题型与答案匹配 | ✅ 0 | choice→单字母, essay→含子问题 |
| R7 | 字段完整性 | ✅ 0 | id/type/question/answer/explanation 必填 |
| R8 | 代码缩进/注释保留 | ✅ 0 | ` ```c ` 代码块排版保留 |
| R9 | 子问题结构 | ✅ 0 | 综合题 `## ①` / `## 1）` 标记正确 |
| R10 | 图片文件命名 | ✅ 0 | 全部 `img_q{n}_{m}.jpg` 格式 |
| R11 | 解析图片隔离 | ✅ 0 | 解析图不在 relatedImages 中 |

### 修复历史统计

| 批次 | 内容 | 数量 |
|------|------|------|
| 批次 7 | 解析图片从 relatedImages 移除 | 6题14张 |
| 批次 7b | `renderMathHtml` 保护 PRESERVED 占位符 | 1 文件 |
| 批次 7c | `renderMathHtml` 新增代码围栏 ```` ``` ```` → `<pre>` | 1 文件 |
| 批次 8 | 全真题 `$` 断裂修复 | 95 处 |
| **批次 9** | **2012 Q41/Q42 缺图修复** | **2 题** |
| **总计** | | **103 处** |

### 真题格式标准规范

#### 1. LaTeX 数学公式

```json
// ✅ 正确：全部内容在同一 $...$ 内
"$\\mathrm{len1} + \\mathrm{len2}$"

// ❌ 错误：\\mathrm 被 $ 分割
"$\\mathrm{len1}$ + $\\mathrm{len2}$"

// ✅ 正确：括号在 $ 内
"$(\\mathrm{x} + \\mathrm{y})$"
```

#### 2. 代码块

```json
// ✅ 正确：用 ```lang 包裹，缩进保留
"```c\nint unique(MGraph G) {\n    int count = 0;\n    return 1;\n}\n```"

// ❌ 错误：txt 代码块用于纯文本包裹
// 前端 renderMathHtml Step 0.3 自动转换 ``` → <pre>
```

#### 3. 表格

```json
// ✅ 正确：HTML <table> 直接嵌入
"<table><tr><td>0</td><td>1</td></tr><tr><td>11</td><td></td></tr></table>"

// renderMathHtml Step 0.5 保护 <table> 标签，自动添加 Tailwind 样式
```

#### 4. 图片

```json
// ✅ 正确：图片文件命名 img_q{n}_{m}.jpg
"/data/exams/exam-408-2024/imgs/img_q47_1.jpg"

// ❌ 错误：hash 命名（已全部归一化）
"/data/exams/exam-408-2024/imgs/4cb810c965af...jpg"

// relatedImages 仅包含题干图片，不包含解析图片
```

#### 5. 选项

```json
// ✅ 正确
"options": ["A. 快速排序", "B. 归并排序", "C. 堆排序", "D. 冒泡排序"]

// 要求：A./B./C./D. 前缀，固定4个，顺序一致
```

#### 6. 答案

```json
// 单选题
"answer": "A"

// 多选题
"answer": "A, B"

// 综合题（含子问题 ## 标记）
"answer": "## (1) 算法的基本设计思想\n...\n## (2) C 语言代码\n```c\n...\n```"
```

#### 7. 特殊符号

```json
// 中文语境：全角标点
"本题考查栈的基本操作，而非队列。"

// 代码/公式：半角符号
"$H(key) = (key \\times 3) \\% 11$"

// 避免：中文后跟半角逗号
// ❌ "操作, 而非"  →  ✅ "操作，而非"
```

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/utils/mathHtml.ts` | 修改 | 新增 Step 0.3：markdown 代码围栏 ` ```lang\ncode``` → `<pre data-language>` |
| `src/utils/mathHtml.ts` | 修改 | Step 0.5 `<pre>` 处理：提取 `data-language` 渲染语言标签栏 |
| `src/data/questions/2024年计算机统考真题及解析_exam.json` | 修改 | Q44 题干地址表用 ` ```txt ` 包裹 |

## [2026-06-22 17:20] 修改批次 10 — 清理已过期的一次性修复/导入脚本

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `scripts/fix-2025-from-mineru.cjs` | 删除 | 一次性修复脚本，引用目录已不存在 |
| `scripts/fix-2024-images.cjs` | 删除 | 一次性图片修复，已纳入历史commit |
| `scripts/fix-latex-frag.cjs` | 删除 | 一次性LaTeX全局修复，已纳入commit |
| `scripts/fix-image-naming.cjs` | 删除 | 一次性图片命名迁移，已完成 |
| `scripts/fix-images-global.cjs` | 删除 | 一次性图片路径归一化，已完成 |
| `scripts/fix-global-patterns.cjs` | 删除 | 一次性批量修复P57/P58/P59，已完成 |
| `scripts/fix-all-exams.cjs` | 删除 | 一次性imageStatus修复，已完成 |
| `scripts/check-latex-frag.cjs` | 删除 | 一次性LaTeX检测工具，已使用 |
| `scripts/validate-exams.cjs` | 删除 | 一次性全局校验，已出报告 |
| `scripts/validate-all-exams.cjs` | 删除 | 一次性全量校验，已使用 |
| `scripts/tag_exam_knowledge.cjs` | 删除 | 一次性知识点标签批量匹配，已完成 |
| `scripts/audit_exam_deep.cjs` | 删除 | 一次性深度审计，硬编码绝对路径 |
| `scripts/diagnose-explanation-images.cjs` | 删除 | 一次性解析图片诊断，已使用 |
| `scripts/extract_os_questions.mjs` | 删除 | 一次性王道OS题目提取，JSON已生成 |
| `scripts/cleanMineruNoise.js` | 删除 | MinerU JSON噪音清洗，源目录已删除 |
| `src/data/questions/ExamMineruImporter.ts` | 删除 | 一次性MinerU导入器，引用目录已不存在 |
| `src/data/questions/extractAnswersFromMd.ts` | 删除 | 一次性MD答案提取脚本，源文件已不存在 |

### 问题 1：Q44 地址表无格式化
**现状**：指令序列 S 用 ` ```txt ` 渲染为代码块，但下面的地址表（地址 0 1 2 3 4 5 6 7）是纯文本，阅读时不易区分。
**修复**：将地址表用 ` ```txt ` 包裹，与指令序列一致的代码块渲染：
```
```txt
0013 DFF0 FF FF FF 7C 70 FE FF FF
0013 DFF8 00 00 00 0C 3C 02 01 FF
0013 E000 F0 F1 00 00 DC EC FF FF
0013 E008 FF FF 01 02 00 00 01 02
```
```

### 问题 2：解析中 ``` 代码围栏显示为纯文本
**现状**：`renderMathHtml()` 只处理 HTML `<pre>` 标签，不处理 markdown 代码围栏。Q41 等题目解析中的 ` ```c ` 代码块显示为纯文本（反引号可见）。
**修复**：新增 Step 0.3，在 Step 0.5（标签保护）之前将 ` ```lang\ncode``` ` 转换为 `<pre data-language="lang"><code>code</code></pre>`，后续由 Step 0.5 统一处理。

**成熟方案参考**：GitHub、LeetCode、Stack Overflow 等成熟产品的做法：
1. 原始 markdown 中 ` ```lang ` → 渲染为带语言标签头的代码块
2. 语言标签显示在代码块顶部的 header bar 中（"C"、"txt" 等）
3. 代码块使用等宽字体 + 圆角边框 + 浅灰背景 + 横向滚动

### 代码块渲染效果
```
┌──────────────┐
│ C            │  ← 语言标签行（仅当有指定语言时显示）
├──────────────┤
│ int unique() │  ← 等宽字体代码内容
│ {            │
│   return 1;  │
│ }            │
└──────────────┘
```

## [2026-06-22 12:53] 修改批次 7b — 修复 renderMathHtml 裸LaTeX检测破坏 %%PRESERVED 占位符

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/utils/mathHtml.ts` | 修改 | 将 HTML 标签保护提到裸 LaTeX 检测之前 + 保护 %%PRESERVED_N%% 占位符 |

### 两次修复迭代

#### 第一次（失败）：
只把 HTML 标签保护提前，但 `%%PRESERVED_N%%` 占位符中的 `PRESERVED_N` 仍被裸 LaTeX 正则 `([A-Za-z0-9]+(?:_[^$\s{}]+)+)` 匹配（`_N` 看起来像下标），KaTeX 渲染后占位符破损，`%%PRESERVED_5%%` 变成 `%%<span class="katex">PRESERVED_5</span>%%`，Step 5 无法恢复。

#### 第二次（修复）：
在裸 LaTeX 检测 (Step 0.7) 中增加对 `%%PRESERVED_N%%` 模式的使用 `protectedZones` 保护，使其跳过裸 LaTeX 检测。

### 最终步骤顺序
| 步骤 | 操作 |
|------|------|
| Step 0 | 标准化 `<img>` 标签，`<br>`→`\n` |
| Step 0.2 | 字面量 `\n`→换行符 |
| Step 0.5 | 保护白名单标签 → `%%PRESERVED_N%%` |
| Step 0.6 | `<eq>`→`$...$` |
| Step 0.7 | 保护已有 `$..$` + `%%PRESERVED_N%%`，然后裸 LaTeX 检测 |
| Step 1-7 | 提取公式 → 剥离标签 → 转义 → 恢复 → 渲染 |

## [2026-06-22 12:40] 修改批次 7 — 解析图片渲染到题干的全局修复

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/data/questions/index.ts` | 修改 | `enrichQuestion()` 运行时过滤 `relatedImages`：排除仅属于解析的图片 |
| `scripts/fix-2024-images.cjs` | 修改 | 新增 `fixExplanationImages()` 函数，直接清洗 JSON 数据 |
| `scripts/diagnose-explanation-images.cjs` | 新增 | 诊断脚本，检测所有试卷中解析图片错误出现在 `relatedImages` 的情况 |
| `src/data/questions/2022-2024 年 *_exam.json` | 修改 | 清洗 6 道题的 `relatedImages`，移除解析专属图片 |

### 根因分析
**问题**：题目 `relatedImages` 字段中包含了仅出现在解析 (`explanation`) 中的图片 `<img>` 标签，前端 PracticeCard 无条件渲染 `relatedImages` 到题目区域，导致解析图片错误显示在题目位置。

**修复方案**（双层防护）：
1. **数据层**（`scripts/fix-2024-images.cjs`）：直接清洗 JSON，从 `relatedImages` 中移除解析专属图片
2. **运行时层**（`src/data/questions/index.ts`）：`enrichQuestion()` 加载时自动过滤

### 受影响题目
| 年份 | 题目 | 移除图片数 | 说明 |
|------|------|-----------|------|
| 2022 | Q003 | 4 张 | 二叉树解析图（img_q3_1~4） |
| 2022 | Q005 | 2 张 | 解析示意图（img_q5_1~2） |
| 2022 | Q039 | 1 张 | 解析配图（img_q39_1） |
| 2023 | Q004 | 1 张 | 解析图（img_q4_1） |
| 2024 | Q009 | 5 张 | 堆排序解析图（img_q9_1~5） |
| 2024 | Q036 | 1 张 | CSMA/CA 流程图（img_q36_1） |
| **总计** | **6 道** | **14 张** | |

### 图片文件清理
| 年份 | 说明 |
|------|------|
| 2022 | 删除 35 个未引用的 hash 命名图片 |
| 2023 | 删除 18 个未引用的 hash 命名图片 |
| 2024 | 删除 17 个 hash 命名图片（保留 14 个 img_q 别名文件） |
| 2025 | 删除 33 个未引用的 hash 命名图片 |

### 关键逻辑（`enrichQuestion`）
```typescript
// 若图片仅在解析中有 <img> 标签而题干没有，从 relatedImages 中移除
// 保留条件：题干有 <img> 标签 / 题干文字引用图片（如"题4图"）
if (questionSrcs.length === 0 && explanationSrcs.length > 0) {
  if (!questionReferencesImage(rawQ)) {
    relatedImages = filtered;  // 排除解析图片
  }
}
```

### 保留不受影响的图片
- Q4（邻接多重表）：通过文字引用 "题4图"，保留 relatedImages ✓
- Q7（二叉搜索树）：通过文字引用 "题7图"，保留 relatedImages ✓
- Q33/Q35/Q37：通过文字引用，保留 relatedImages ✓
- Q43（指令格式+数据通路）：通过文字引用 "题43图(a)/(b)"，保留 relatedImages ✓
- Q47（AS 拓扑）：题干有 `<img>` 标签，保留 relatedImages ✓

## [2026-06-22 12:00] 修改批次 6 — 2024 Q47 图片引用修正

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/data/questions/2024年计算机统考真题及解析_exam.json` | 修改 | 将 2024 Q47 题干和 `relatedImages` 中的图片引用从 `img_q47_1.jpg` 修正为实际存在的 `4cb810c965af82d743f08c18c7dc9b8d4ebce8f7032ccc44396cc5460c3ce289.jpg` |

### 代码摘要
```typescript
// src/data/questions/2024年计算机统考真题及解析_exam.json 关键变更
- /data/exams/exam-408-2024/imgs/img_q47_1.jpg
+ /data/exams/exam-408-2024/imgs/4cb810c965af82d743f08c18c7dc9b8d4ebce8f7032ccc44396cc5460c3ce289.jpg
```

## [2026-06-22] 修改批次 5 — 图片命名规范化

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `scripts/fix-image-naming.cjs` | 新增 | 图片命名规范化修复脚本 |
| `src/data/questions/mineruPatternLibrary.ts` | 修改 | 新增 P61-IMAGE-NAMING-CONVENTION |
| `src/data/questions/2022-2025 年 *.json` | 修改 | 图片引用路径 hash→img_q{n}_{m} |
| `public/data/exams/exam-408-{22,23,24,25}/imgs/` | 修改 | 38 张图片复制为 img_q{n}_{m}.jpg |

### 修复内容
| 年份 | hash 图片数 | 说明 |
|------|------------|------|
| 2022 | 10 张 | Q3(4张) Q5(2张) Q6(3张) Q39(1张) |
| 2023 | 7 张 | Q4/Q5/Q38/Q41/Q47 |
| 2024 | 14 张 | Q4/Q7/Q9(5张)/Q33/Q35/Q36/Q37/Q43(2张)/Q47 |
| 2025 | 7 张 | Q33/Q36/Q38/Q42/Q43/Q44/Q47 |

### 新增 Pattern

| ID | 名称 | 严重度 | 策略 | 说明 |
|----|------|--------|------|------|
| P61 | IMAGE-NAMING-CONVENTION | info | manual | 图片文件应使用 img_q{n}_{m}.jpg 命名，检测 hash 命名 |

## [2026-06-22] 修改批次 3 — 图片显示修复（3 个问题）

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `scripts/fix-images-global.cjs` | 新增 | 全局图片修复脚本：markdown→HTML、relatedImages 同步 |
| `scripts/diagnose-images.cjs` | 新增/删除 | 临时诊断脚本，用后即删 |
| `2009-2024 共 16 个 _exam.json` | 修改 | relatedImages 从 HTML img 标签同步（93 题） |

### 修复内容

#### 1. 2024 Q47 缺图
- **问题**：题干提到"如题47图所示"和"题47图"，但无 `<img>` 标签，只有 relatedImages 指向文件
- **修复**：将题干中的"题47图"文本替换为 `<div><img src="9facf34d...jpg" alt="题47图" /></div>`

#### 2. 2024 Q44 多余图片
- **问题**：`relatedImages` 包含 `865b1913...jpg`（题44图），但题干已包含完整的内存内容文本，前端多渲染了一张重复图片
- **修复**：从 `relatedImages` 中移除该图片引用

#### 3. 解析图片不能显示（全局修复）
- **根因**：后端导数据时使用了 markdown 图片语法 `![图2](/data/exams/xxx/xxx.jpg)`，前端 `renderMathHtml()` 只处理 KaTeX，不处理 markdown，导致显示为原始文本
- **修复**：将 6 处 markdown 图片自动转换为 HTML `<img>` 标签
  - 2022 Q003 explanation（4张）
  - 2022 Q005 explanation（2张）
  - 2022 Q039 explanation（1张）
  - 2023 Q004 explanation（1张）
  - 2024 Q009 explanation（5张）
  - 2024 Q036 explanation（1张）

#### 4. relatedImages 自动同步
- **修复**：扫描所有 exam 文件，从 `<img>` 标签提取图片路径并同步到 `relatedImages`（共 93 道题）
- **覆盖年份**：2009-2024 的 16 个计算机统考真题文件

### 已验证
| 检查项 | 状态 |
|--------|------|
| Q009 explanation 图片显示 | ✅ `![图2]`→`<img>` 标签 |
| Q036 explanation 图片显示 | ✅ `![下图]`→`<img>` 标签 |
| Q047 题47图渲染 | ✅ 添加 `<img>` 标签 |
| Q044 多余图片 | ✅ 从 relatedImages 移除 |
| Q009 relatedImages | ✅ 5 张图片同步 |
| 2022/2023 年解析图片 | ✅ 全部转为 HTML |

## [2026-06-22] 修改批次 4 — 全局审阅修复（知识点+LaTeX+cleanText+题型适配）

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `src/data/questions/mineruPatternLibrary.ts` | 修改 | 新增 P57/P58/P59/P60 四个检测模式 |
| `src/data/questions/index.ts` | 修改 | 修复 cleanText() 保留结构化标签 |
| `scripts/fix-global-patterns.cjs` | 新增 | 全局 Pattern 修复脚本 |
| `2009-2025 共 17 个 _exam.json` | 修改 | 应用全部自动修复 |

### 新增 Pattern

| ID | 名称 | 严重度 | 策略 | 说明 |
|----|------|--------|------|------|
| P57 | KNOWLEDGE-VALIDATION | warning | auto | 校验 knowledgeNodeIds 是否属于已知知识点树，移除无效 ID |
| P58 | BARE-LATEX-AUTO-FIX | warning | auto | 自动将无 $ 包裹的 LaTeX 命令包裹 $...$ |
| P59 | MULTI-CHOICE-DOWNGRADE | warning | auto | 多选题答案仅单字母降级为单选题 |
| P60 | CODE-BLOCK-INDENT | info | auto | 代码块缩进校验（仅检测） |

### 修复数据

| 类别 | 数量 | 说明 |
|------|------|------|
| **P57 知识点ID清理** | 24 处 | 移除无效知识点 ID（如 `co-7-1`、`cn-5-5`、`co-5-3` 等不存在于知识点树中的 ID） |
| **P58 裸LaTeX包裹** | 724 处 | 将 `\mathrm{F}`、`\log_2`、`\frac{1}{2}` 等无 $ 包裹的 LaTeX 命令自动包裹 $...$ |
| **P59 多选题降级** | 0 题 | 本次未发现需要降级的题目 |
| **cleanText 保留标签** | — | `<a>` `<ul>` `<ol>` `<li>` `<h1-6>` 不再被 cleanText 移除 |

### 修复的具体问题

| 问题 | 修复 |
|------|------|
| 2022 Q016 存在无效知识点 `co-7-1` | 移除 |
| 2022 Q024 存在无效知识点 `co-7-2` | 移除 |
| 2022 Q033 存在无效知识点 `cn-5-5` | 移除 |
| 2025 Q037 存在无效知识点 `cn-4-6` | 移除 |
| 2025 Q040 存在无效知识点 `cn-6-4`, `co-7-1` | 移除 |
| 2009-2025 所有解析中 `\mathrm`、`\log`、`\frac` 裸命令 | 自动包裹 $...$ |
| 题干/解析中的 `<a>` 链接、`<ul>` 列表内容 | 保留原有结构标签 |
