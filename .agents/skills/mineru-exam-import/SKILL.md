---
name: mineru-exam-import
description: |
  MinerU PDF试卷导入工具 - 将MinerU解析的PDF试卷数据转换为前端刷题中心格式。
  使用场景：
  (1) 导入新的MinerU提取的试卷JSON数据到DayTrack刷题中心
  (2) 检测和修复MinerU OCR数据中的常见异常模式
  (3) 生成导入异常报告并自动修复可修复的问题
  (4) 验证导入数据的质量和完整性
  触发条件：用户提到"导入试卷"、"MinerU"、"PDF试卷"、"刷题数据"等关键词时触发。
---

# MinerU 试卷导入 Skill

## 概述

将 MinerU 解析的 PDF 试卷数据（JSON/HTML 格式）转换为前端 PracticeQuestion 格式，同时应用自动修复并生成导入报告。

## 数据流

```
MinerU PDF 解析输出 (HTML/JSON)
    ↓
MinerU 原始 JSON（如 MinerU_xxx.json）
    ↓
ExamMineruImporter.ts 处理:
  1. 过滤考试说明（P12）
  2. applyAutoFixes() — 自动修复
  3. extractEnglishOptions() — 提取英语选项
  4. extractEmbeddedOptionA() — 提取嵌入选项A
  5. normalizeTableBlock() — HTML表格→结构化
  6. mergeAdjacentTextBlocks() — 合并相邻文本块
  7. detectAnomalies() — 异常标记 needs_review
    ↓
输出: *_mineru_exam.json → *_exam.json
    ↓
subjectsConfig.ts 注册 → index.ts 懒加载 → PracticePage 使用
```

## 异常模式库 (Pattern Library)

共 53 个检测模式（P01-P53 + D01 + R01），详见 `references/pattern-library.md`。

核心模式：
| ID | 名称 | 严重度 | 策略 |
|---|---|---|---|
| P01 | 选项缺失 | warning | merge-existing |
| P02 | 答案缺失 | error | merge-existing |
| P03 | 选项A嵌入题干 | warning | manual |
| P04 | HTML表格未结构化 | info | auto |
| P05 | Mermaid图表 | info | auto |
| P06 | 综合题无答案 | info | auto |
| P07 | 多余空白 | info | auto |
| P08 | 相邻文本块 | info | auto |
| P09 | 答案格式异常 | warning | auto |
| P10 | 非选择题含选项 | warning | auto |
| P11 | ID前缀不一致 | warning | auto |
| P12 | 考试说明误识别 | error | manual |
| P13 | 选项嵌入题干(英语) | warning | auto |
| P14 | 题型标记错误 | warning | manual |
| P15 | 英语选项格式 | info | auto |
| P16 | 题干过短 | warning | manual |
| P17 | 重复ID | error | manual |
| P45 | 跨页文本拼接 | warning | auto |
| P46 | 伪表格重建 | info | auto |
| P47 | LaTeX环境完整性 | error | auto |
| P48 | 多选题特征推断 | warning | auto |
| P49 | 图片完整性校验 | error | manual |
| P50 | 私有区字符映射 | warning | auto |

截断检测：
- 字段级截断：检查文本是否在词中间被截断
- 数组级截断：检查选项D是否丢失
- 文件级截断：JSON文件完整性预检

## 导入流程

### 步骤 1: 准备数据

将 MinerU 提取的 JSON 文件放入 `src/data/questions/` 目录：
- 原始文件: `MinerU_xxx.json`
- 转换后: `xxx_mineru_exam.json`

### 步骤 2: 运行导入器

```bash
npx tsx src/data/questions/ExamMineruImporter.ts
```

### 步骤 3: 检查报告

导入器会生成 `mineru-import-report.json`，包含：
- 总题数、导入数、修复数、过滤数
- 需复核题目列表
- 剩余异常详情

### 步骤 4: 注册试卷

在 `src/data/questions/subjectsConfig.ts` 中添加新试卷：

```typescript
// 真题
{ id: 'exam-xxx-2024', name: '2024年真题', year: 2024, file: () => import('./2024年_exam.json') }
```

### 步骤 5: 验证

```bash
npm run test -- --run src/data/questions/__tests__/mineruImport.test.ts
npm run lint
```

## 常见问题处理

### 英语阅读理解题

MinerU 常将选项嵌入题干：`[A] option1 [B] option2`

自动修复（P13）会：
1. 提取 `[A] [B] [C] [D]` 格式选项
2. 从题干中移除选项部分
3. 设置 `type: 'choice'`

### 考试说明误识别

MinerU 常将考试说明识别为第一题（P12）：
- 特征: 题干以"答题前,考生须在"开头
- 处理: 自动过滤，不导入

### 选项A嵌入题干

OCR 常将选项A拼接到题干末尾（P03）：
- 特征: 题干末尾有 `A.xxx` 或 `A 仅X`
- 处理: 从题干提取并重建选项数组

## 测试

回归测试位于 `src/data/questions/__tests__/mineruImport.test.ts`，包含：
- Pattern 定义完整性测试
- 各 Pattern 单元测试
- 数据完整性测试
- 异常检测集成测试
- 自动修复效果测试

新增 Pattern 时必须同步添加测试用例。
