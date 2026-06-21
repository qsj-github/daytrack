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

### 待处理（非本次修复范围）
- 2009-2021 年简答题 question/explanation 中使用 HTML `<img>` 标签但未同步到 relatedImages 的问题已在本次修复中覆盖
- 2025 年真题 Q005 答案和解析均为空（MinerU 源文件 OCR 截断）
