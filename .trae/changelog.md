# Changelog

## [2026-06-22] 修改批次 2 — 2025 年真题 + patternLibrary 扩充 + 脚本清理

### 变更文件
| 文件路径 | 操作类型 | 修改说明 |
|---------|---------|---------|
| `scripts/fix-2025-from-mineru.cjs` | 新增 | 2025 年真题从 MinerU 源文件修复脚本 |
| `src/data/questions/mineruPatternLibrary.ts` | 修改 | 新增 P54/P55/P56 三个检测模式 |
| `src/data/questions/2025年计算机统考真题及解析_exam.json` | 修改 | 清空 Q004/Q006/Q009 的错位解析 |
| `tmp_img_check.cjs` | 删除 | 临时诊断脚本 |

### 修复内容

#### 1. 清理临时脚本
- 删除 `tmp_img_check.cjs`（临时的图片诊断脚本）
- 其核心功能（检测 question/explanation 中的 img 标签并与 relatedImages 对比）已抽象为 P54

#### 2. patternLibrary 新增 3 个模式

| ID | 名称 | 严重度 | 策略 | 说明 |
|----|------|--------|------|------|
| P54 | IMAGE-STATUS-MISMATCH | warning | auto | imageStatus 与实际的 img 标签或 relatedImages 不匹配 |
| P55 | EXPLANATION-EMPTY | warning | manual | 选择题解析为 null 或空字符串 |
| P56 | CHOICE-ANSWER-EMPTY-STRING | error | manual | 选择题答案为空字符串（非 null） |

#### 3. 从 MinerU 源文件修复 2025 年真题
- 新增 MinerU 源目录 `25年408.pdf-616ba0e5-833b-499e-bebc-93d6c5d2e676/`
- 对比 full.md + content_list_v2 确认：

| 题目 | 状态 | 修复 |
|------|------|------|
| Q004 | answer="B" 正确，explanation 错位（含 Q19 PC/CPU 内容） | 清空 explanation |
| Q005 | answer=""，源文件也无答案（OCR 截断，频率数列只有6个值） | 标记 needs_review |
| Q006 | answer="C" 正确，explanation 错位（含 Q15 小端存储） | 清空 explanation |
| Q008 | explanation=null，源文件也无解析 | 标记 needs_review |
| Q009 | explanation 错位（含 Q19 PC/CPU 内容） | 清空 explanation |
| Q020 | answer="A" 正确，explanation=""，源文件也无解析 | 标记 needs_review |

#### 4. 全局校验脚本保留
- `scripts/validate-all-exams.cjs` → 保留，可重复运行
- `scripts/fix-2024-images.cjs` → 保留
- `scripts/fix-all-exams.cjs` → 保留

### 待处理问题（需人工复核）

| 文件 | 问题 | 严重度 |
|------|------|--------|
| 2025年 Q005 | 答案和解析均为空（源文件 OCR 截断） | error |
| 2025年 Q004/Q006/Q008/Q009/Q020 | 解析为空（源文件无解析内容） | warning |
| 2024年 4张图片 | `135e394a...jpg` 等未被任何题目引用 | info |

### 已知设计
- 2025 年 MinerU 源文件中，参考区（答案解析）对 Q4/Q5/Q6/Q8/Q9/Q20 仅有答案无解析，因此无法从源文件恢复解析
