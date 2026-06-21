# Changelog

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
