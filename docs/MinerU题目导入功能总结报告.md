# DayTrack 题目导入功能 — 综合总结报告

> 生成时间: 2026-06-17 | 覆盖范围: MinerU PDF试卷导入系统全量错误、解决方案、源文件与技术栈

---

## 一、系统概述

### 1.1 核心目标

将 MinerU 解析的 PDF 试卷数据（JSON/HTML 格式）转换为前端 `PracticeQuestion` 格式，同时应用自动修复并生成导入报告。

### 1.2 数据流

```
MinerU PDF 解析输出 (HTML/JSON/Markdown)
    ↓
MinerU 原始 JSON（MinerU_xxx.json）
    ↓
mineruImporter.ts 处理:
  1. 过滤考试说明（P12/P43）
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

### 1.3 核心原则

| 数据源 | 职责 | 提供内容 |
|--------|------|---------|
| **content_list.json** | 骨架 | 选择题解析文本 |
| **MinerU markdown** | 内容 | 题目文本、选项、答案表格、简答题解析 |

---

## 二、全部错误问题及解决方案

### 2.1 导入解析层错误 (Bug 1-6)

| # | 错误问题 | 根因 | 解决方案 | 状态 |
|---|---------|------|---------|------|
| 1 | 选择题只解析了20题（应40题） | 内层循环遇到 `## 二、综合应用题` 标题时 break，但该标题在选择题21-40之前 | 移除 `## 二、综合应用题` 停止条件，仅在 `## 参考答案` 时停止 | ✅ 已修复 |
| 2 | 简答题(41-47)全部丢失 | 简答题格式为 `41.（10分）` 而非 `41. `，正则 `^\d+\.\s+` 不匹配 | 改为区间解析法——先定位所有题号行位置，再按行区间提取每题内容 | ✅ 已修复 |
| 3 | 选择题答案全部为空 | 答案在MD的HTML表格 `<td>N.</td><td>X</td>` 中，未被解析 | 从"参考答案"后的HTML表格提取答案字母 | ✅ 已修复 |
| 4 | 部分年份出现50+题（应47题） | MD中其他编号行（如选项中的数字）被误识别为题号 | 添加去重逻辑——同一题号只保留第一个匹配 | ✅ 已修复 |
| 5 | 2020年只解析出27题（应47题） | 2020年MD使用特殊格式：题目编号无空格、使用`【参考答案】`格式、行格式答案 | 添加3个兼容层：无空格正则、方括号格式匹配、行格式答案提取 | ✅ 已修复 |
| 6 | 考试说明噪音被误识别为选择题 | 考试说明以编号行开头，匹配了选择题正则 | 添加噪音过滤正则（但粗粒度正则曾误删合法题目，需精确策略） | ⚠️ 部分修复 |

### 2.2 2021年真题错误 (13项)

| # | 错误问题 | 根因 | 解决方案 |
|---|---------|------|---------|
| 1 | Q029 选项A嵌入题干 | MinerU parser的选项提取正则要求字母后有句点(`/[A-D]\s*[.．]\s*\S/`)，OCR产出"A 仅 I"无句点时选项A留在题干 | 从question文本移除重复的选项A，Pattern P03 |
| 2 | Q041 题干文本重复 | MinerU扫描时重复识别同一区域 | 移除重复段落，Pattern P31 |
| 3 | Q042 answer+explanation均null | 源数据缺失 | 从MinerU markdown恢复完整答案 |
| 4 | Q008/Q013/Q020/Q027 解析截断 | MinerU OCR在页面边界处截断文本 | 从MinerU markdown恢复完整解析，Pattern P29 |
| 5 | Q038 选项转义下划线 | OCR/MinerU导出时对下划线进行了JSON转义 | `CLOSE\_WAIT` → `CLOSE_WAIT`，Pattern P36 |
| 6 | Q001/Q004/Q005/Q006/Q009/Q011 解析中img标签显示为原始HTML | `renderMathHtml()`白名单机制在边界情况下未正确保留`<img>`标签 | 将`<img>`从explanation移至`relatedImages`使用绝对路径，Pattern P40 |
| 7 | Q040 解析包含试卷章节标题 | OCR提取时将试卷的章节分隔标题误入上一题的解析文本 | 移除解析末尾"## 二、综合应用题"，Pattern P38 |
| 8 | Q047 图片重复渲染 | question文本含`<img>`+`relatedImages`同图→双重渲染 | 移除`relatedImages`，图片保留在question文本中，Pattern P41 |
| 9 | 图片-题目系统性错位(5处) | 图片按PDF页面顺序编号，JSON按题目序号引用，未验证实际内容 | 逐一查看每张图片内容，重新分配错误引用 |
| 10 | Q041 题干不完整 | 数据提取时遗漏 | 补全算法要求(返回值说明+3个子问题) |
| 11 | Q043 题干不完整 | 从2个子问题补全至5个子问题 | 与answer的5段回答匹配 |
| 12 | escapeRegExp未转义`/`导致正则失败 | `escapeRegExp()`不转义`/`，URL中的`/`被JS正则当作分隔符 | 在`escapeRegExp()`中添加`/`→`\\/`转义 |
| 13 | 简答题answer===explanation | MinerU导入器对简答题未区分answer/explanation | 清空explanation，只保留answer，Pattern P44 |

### 2.3 2022年真题错误 (16项)

| # | 错误问题 | 根因 | 解决方案 |
|---|---------|------|---------|
| 1 | Q001 选择题答案null | MinerU答案表有"1. B"但原始导入未携带 | 设置answer="B" |
| 2 | Q002/Q003/Q004 解析错位 | 原始数据导入时将Q47的CSMA/CD计算分配给Q2-Q4 | 清空错误解析 |
| 3 | Q005 选项A "2"→"T2" | OCR字符错误 | 修正为"T2" |
| 4 | Q009 选项D "II"→"III" | OCR字符错误 | 修正为"III" |
| 5 | Q022 选项A嵌入题干 | 同2021 Q029 | 从question提取选项A，移入options数组 |
| 6 | Q026 选项为空(null) | MinerU漏识别 | 从已有数据补充 |
| 7 | Q030 选项合并+OCR错误 | "A. 灭置换算法 B. 工作集的大小"合并，"页置换算法"被OCR为"灭置换算法" | 拆分合并选项+修正OCR，Pattern P19/P21 |
| 8 | Q041-Q047 简答explanation=answer | 同年份相同根因 | 清空explanation只保留answer |
| 9 | Q45 图片缺失(1张) | `fix_2022_exam.cjs`的imgMap只映射了`type:"image"`块，遗漏`type:"table"`块中的image_source路径 | 补充遗漏图片到`relatedImages`和题干HTML，Pattern P19-MULTI-IMAGE-MISSING |
| 10 | Q43/Q44/Q46 公式错乱 | MinerU OCR产出畸形LaTeX（多余花括号、`\mathocr`垃圾字符） | 用干净LaTeX重写，Pattern P25 |
| 11 | Q46 `<eq>`标签 | MinerU用`<eq>...</eq>`表示行内数学 | 替换为`$...$`，Pattern P24 |
| 12 | Q47 LaTeX未用`$...$`包裹 | OCR丢失了`$...$`定界符 | 添加`$...$`定界符，Pattern P42 |
| 13 | Q1 代码OCR损坏 | `i<n:`→`i<n;`, `in* i-0`→`int i=0` | 正则替换修复 |
| 14 | Q26尾部A.1已移除 | 解析噪音 | 移除多余文本 |
| 15 | Q47考试标题噪音已清除 | MinerU将考试标题误入题目 | 移除噪音 |
| 16 | Q5/Q12/Q17/Q34 KaTeX空格 | `$ n(n>2) $`导致公式占整行 | 移除`$`内空格，Pattern P22 |

### 2.4 通用Pattern异常模式 (共50个)

#### 数据层模式 (P01-P44 + P45-P50 + D01)

| ID | 名称 | 严重度 | 修复策略 | 说明 |
|----|------|--------|---------|------|
| P01 | 选项缺失 | warning | merge-existing | 选择题选项<4个 |
| P02 | 答案缺失 | error | merge-existing | 选择题answer为空 |
| P03 | 选项A嵌入题干 | warning | manual | 题干末尾有`A.xxx` |
| P04 | HTML表格未结构化 | info | auto | contentBlocks含html表格 |
| P05 | Mermaid图表 | info | auto | code块含mermaid语法 |
| P06 | 综合题无答案 | info | auto | essay答案为null（正常） |
| P07 | 多余空白 | info | auto | 连续空格/行尾空白 |
| P08 | 相邻文本块 | info | auto | 连续text类型块 |
| P09 | 答案格式异常 | warning | auto | 含`[A-D].`前缀 |
| P10 | 非选择题含选项 | warning | auto | 非choice类型有options |
| P11 | ID前缀不一致 | warning | auto | `mineru-`→`exam-` |
| P12 | 考试说明误识别 | error | manual | 以考试说明文本开头 |
| P13 | 选项嵌入题干(英语) | warning | auto | `[A] [B] [C] [D]`格式 |
| P14 | 题型标记错误 | warning | manual | short-answer但含选项 |
| P15 | 英语选项格式 | info | auto | `[A]`→`A.`格式 |
| P16 | 题干过短 | warning | manual | <10字符 |
| P17 | 重复ID | error | manual | 同试卷ID重复 |
| P18 | 解析错位 | error | manual | 解析主题≠题目主题(关键词交叉检测) |
| P19 | 多图题目遗漏图片 | error | manual | 题干提及多图但relatedImages不足 |
| P20 | 简答answer=explanation | warning | auto | 截取answer为摘要 |
| P21 | OCR识别错误 | warning | auto | 三又树→三叉树等 |
| P22 | KaTeX公式空格 | warning | auto | `$`内多余空格 |
| P23 | 选择题答案null | error | merge-existing | answer字段为null |
| P24 | 解析含原始HTML | warning | auto | `<table>`/`<eq>`标签 |
| P25 | LaTeX公式垃圾字符 | warning | auto | `\mathocr`/`{ : }` |
| P26 | LaTeX双重转义 | error | auto | `\\\\overline`→`\\overline` |
| P27 | 裸LaTeX未包裹 | warning | manual | LaTeX不在`$`内 |
| P28 | LaTeX数字空格 | warning | auto | `\frac{6 4}`→`\frac{64}` |
| D01 | 答案与解析重复 | error | 清空explanation | 逐字节相同 |
| P29 | 解析截断 | warning | manual | 末尾无完整句子 |
| P30 | OCR字符替换错误 | warning | auto | 1↔I, 0↔O, 又↔叉 |
| P31 | 题干文本重复 | error | auto | 同段落出现两次 |
| P32 | 选项格式不一致 | info | auto | 前缀不统一 |
| P33 | 简答explanation=answer | info | 清空explanation | D01覆盖 |
| P34 | imageStatus不一致 | info | 更新status | 有图但标no_image |
| P35 | 缺少source字段 | info | 自动补充 | enrichQuestion层 |
| P36 | 选项转义下划线 | warning | auto | `\_`→`_` |
| P37 | 解析中图片相对路径 | warning | auto | `imgs/`→绝对路径 |
| P38 | 解析含试卷章节标题 | warning | auto | 移除末尾标题 |
| P39 | 简答题图片重复渲染 | warning | auto | stripDuplicateImgTags |
| P40 | 解析img显示为原始HTML | error | 移至relatedImages | 白名单机制边界 |
| P41 | 简答question+RI同图重复 | error | 移除relatedImages | contentBlocks+RI双重 |
| P42 | LaTeX公式未包裹 | warning | auto | 添加`$...$` |
| P43 | 考试说明被误识别为题目 | error | 过滤 | 关键词匹配 |
| P44 | 简答answer=explanation | info | 清空explanation | 年份范围2009-2020 |
| **P45** | **跨页文本拼接** | **warning** | **auto** | **相邻page块末尾无标点且下一块首字符非题号时自动merge** |
| **P46** | **伪表格重建** | **info** | **auto** | **连续多行匹配对齐模式时转为结构化options或table块** |
| **P47** | **LaTeX环境完整性** | **error** | **auto** | **检测begin/end对，缺失时降级为纯文本** |
| **P48** | **多选题特征推断** | **warning** | **auto** | **答案含≥2个字母但type为choice时修正为multi-choice** |
| **P49** | **图片完整性校验** | **error** | **manual** | **检查base64长度是否为4的倍数、能否正常decode** |
| **P50** | **私有区字符映射** | **warning** | **auto** | **Unicode Private Use Area → 标准LaTeX/Unicode替换** |

#### 渲染层模式 (R01)

| ID | 名称 | 修复位置 | 说明 |
|----|------|---------|------|
| R01 | 答案未走KaTeX渲染 | PracticeCard.tsx | 使用`renderMathHtml()`处理answer |

### 2.5 截断检测机制 (3类)

| 类型 | 现象 | 根因 | 检测方法 | 修复方案 |
|------|------|------|---------|---------|
| **字段级截断** | explanation/question末尾突然中断在词中间 | MinerU单条文本块有最大长度限制 | 检查字段是否以汉字/英文单词中间结尾（正则 `/[\u4e00-\u9fa5a-zA-Z]$/`且后文无标点） | 回溯MinerU原始markdown按位置重新截取 |
| **数组级截断** | 选择题只有A/B/C三个选项，D选项消失 | D选项与下一题题干在同一文本块被误切 | options.length===3且下一题question开头含"D."/"(D)" | 从下一题提取D选项回填 |
| **文件级截断** | JSON文件末尾不完整，parse失败 | 写入进程被kill或磁盘满 | 导入前try-catch parse + 检查文件尾是否为`]`或`}` | 自动定位最后一个完整对象截断损坏部分 |

---

## 三、导入用到的源文件和技术

### 3.1 核心源文件

| 文件路径 | 用途 |
|---------|------|
| `src/data/questions/mineruPatternLibrary.ts` | 50个异常模式的detect/fix函数定义 |
| `src/data/questions/mineruImporter.ts` | 导入管线入口点 |
| `src/data/questions/mineruAnomalyReport.ts` | 异常报告包装器 |
| `src/data/questions/subjectsConfig.ts` | 试卷注册配置 |
| `src/data/questions/index.ts` | 题目数据加载入口 |
| `src/utils/mathHtml.ts` | LaTeX数学公式渲染(`renderMathHtml()`) |
| `src/components/PracticeCard.tsx` | 刷题卡片组件(渲染answer/explanation/relatedImages) |
| `src/data/questions/__tests__/mineruImport.test.ts` | 导入功能回归测试 |

### 3.2 Skill定义文件

| 文件路径 | 用途 |
|---------|------|
| `.agents/skills/mineru-exam-import/SKILL.md` | Skill概述、数据流、常见问题 |
| `.agents/skills/mineru-exam-import/references/pattern-library.md` | 50个异常模式完整参考文档 |
| `.agents/skills/mineru-exam-import/references/exam-import-spec.md` | 408真题导入规范(253行) |
| `.agents/skills/mineru-exam-import/references/exam-2021-processing-spec.md` | 2021年处理规范模板 |

### 3.3 数据文件

| 文件路径 | 用途 |
|---------|------|
| `src/data/questions/*_mineru_exam.json` | MinerU原始提取数据(2009-2022共14份) |
| `src/data/questions/*_exam.json` | 清洗后的标准格式数据 |
| `src/data/questions/mineru-import-report.json` | 最新导入报告 |
| `public/data/exams/{examId}/imgs/` | 试卷图片目录 |
| `src/data/questions/import2009_2015.ts` | 2009-2015年批量导入脚本 |
| `src/data/questions/fix_2022_exam.cjs` | 2022年修复脚本 |

### 3.4 技术栈

| 技术 | 用途 |
|------|------|
| **TypeScript** | 核心导入管线、Pattern定义、类型系统 |
| **Vitest + jsdom + fake-indexeddb** | 单元测试框架 |
| **KaTeX** | 数学公式渲染(行内`<span class="katex">`+块级`<BlockMath>`) |
| **Zustand + Dexie.js** | 状态管理+IndexedDB持久化 |
| **React 18** | 前端UI框架 |
| **Vite** | 构建工具 |
| **Tailwind CSS** | 样式框架 |
| **Node.js (tsx)** | 运行导入脚本(`npx tsx src/data/questions/mineruImporter.ts`) |
| **CommonJS (.cjs)** | 修复脚本格式(避免ESM转义地狱) |
| **Web Crypto API** | SHA-256密码哈希 |
| **正则表达式** | 90%的OCR错误修复通过正则完成 |

### 3.5 导入流程命令

```bash
# 运行导入器
npx tsx src/data/questions/mineruImporter.ts

# 运行回归测试
npm run test -- --run src/data/questions/__tests__/mineruImport.test.ts

# Lint检查
npm run lint

# 注册新试卷 → src/data/questions/subjectsConfig.ts
```

---

## 四、已导入试卷清单

| 试卷 | ID | 题数 | 年份 | 状态 |
|------|-----|------|------|------|
| 408计算机统考真题 | exam-408-2009 ~ exam-408-2022 | 47题/年(40选择+7简答) | 2009-2022 | ✅ 14年657题全部导入 |
| 数学二2020 | exam-math2-2020 | 23题 | 2020 | ✅ 已导入 |
| 王道教材练习 | wangdao-* | 按章节 | — | ✅ 4册已导入 |

> 注: 2020年为特殊格式(39选择+7简答=46题，Q001是考试说明噪音)

---

## 五、关键经验教训

### 5.1 数据质量
- **JSON管骨架，MD管内容**: content_list.json提供解析文本骨架，MinerU markdown提供完整题目内容
- **2021/2022为绝对标准模板（红线）**: 所有新导入必须遵循其JSON格式、字段命名、图片引用方式
- **两遍扫描策略**: 第一遍定位题号索引，第二遍按区间解析内容，比单遍扫描更健壮
- **MinerU markdown比JSON更可靠**: `_mineru_exam.json`是处理后的，`MinerU_markdown_*.md`是原始内容

### 5.2 修复原则
- **永久代码修复，不用临时脚本**: 用户要求"不要写脚本解决，用程序debug永久的杜绝此类问题的再次出现"
- **修复成功的Pattern必须写入全局**: 每个修复必须同时更新`mineruPatternLibrary.ts`(代码)和`MEMORY.md`(记忆)
- **审查驱动修改**: 先找出问题再做修改，不做预防性修改

### 5.3 常见陷阱
- **JS字符串中$符号陷阱**: `'$S_{AC}=0$'`中`$`后跟`{`可能被解释为替换模式
- **LaTeX双重转义**: JS字符串`'\\\\overline{A}'`→JSON`\\overline{A}`→前端显示字面量
- **escapeRegExp需转义`/`**: URL中的`/`被JS正则当作分隔符导致静默失败
- **grid overflow-hidden使overflow-y-auto不可协商**: 禁止在PracticeCard内创建嵌套滚动容器
- **explanation中不应包含`<img>`标签**: 所有图片应通过`relatedImages`数组渲染

---

## 六、统计摘要

| 指标 | 数值 |
|------|------|
| 异常模式总数 | 50个 (P01-P50 + D01 + R01) |
| 代码中已实现模式 | 28个 → 目标50个 |
| 截断检测机制 | 3类 (字段/数组/文件级) |
| 已导入试卷数 | 15份 |
| 已导入题目总数 | 657+ (14年408真题) |
| 导入规范文档 | 4份 |
| 回归测试 | 13+ (mineruImport.test.ts) |
| 已修复Bug | 6个导入Bug + 35+个数据Bug |
| Skill定义 | .agents/skills/mineru-exam-import/ |

---

## 七、待实现新Pattern (P45-P50)

### 7.1 P45-跨页文本拼接

**检测条件**: 相邻page块末尾无标点且下一块首字符非题号
**严重度**: warning
**修复策略**: auto — 自动merge并去除页眉页脚噪音

### 7.2 P46-伪表格重建

**检测条件**: 连续多行匹配 `^\s*\w+\s+[\d\.]+\s+` 等对齐模式
**严重度**: info
**修复策略**: auto — 强制转为结构化options或table块

### 7.3 P47-LaTeX环境完整性

**检测条件**: `\begin{xxx}` 无对应 `\end{xxx}`
**严重度**: error
**修复策略**: auto — 从上下文补全或降级为纯文本

### 7.4 P48-多选题特征推断

**检测条件**: 答案字段包含≥2个字母（如"ABD"）但type为choice
**严重度**: warning
**修复策略**: auto — 自动修正type为multi-choice

### 7.5 P49-图片完整性校验

**检测条件**: base64长度不是4的倍数或无法正常decode
**严重度**: error
**修复策略**: manual — 从原始HTML重新提取

### 7.6 P50-私有区字符映射

**检测条件**: 文本包含Unicode Private Use Area字符
**严重度**: warning
**修复策略**: auto — 替换为标准LaTeX/Unicode

---

## 八、截断检测函数规范

### 8.1 字段级截断检测

```typescript
function detectFieldTruncation(text: string): boolean {
  if (!text || text.length < 5) return false;
  // 检查末尾是否为汉字或英文字母（非标点结尾）
  return /[\u4e00-\u9fa5a-zA-Z]$/.test(text);
}
```

### 8.2 数组级截断检测

```typescript
function detectOptionTruncation(q: Record<string, unknown>, nextQ?: Record<string, unknown>): boolean {
  if (q.type !== 'choice') return false;
  const opts = getOptions(q);
  if (opts.length !== 3 || !nextQ) return false;
  const nextText = getQuestionText(nextQ);
  return /^D[.．\s]/.test(nextText) || /^\(D\)/.test(nextText);
}
```

### 8.3 文件级截断预检

```typescript
function validateJsonFile(filePath: string): { valid: boolean; error?: string } {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    JSON.parse(content);
    return { valid: true };
  } catch (e) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const trimmed = content.trimEnd();
    if (!trimmed.endsWith(']') && !trimmed.endsWith('}')) {
      return { valid: false, error: 'File truncated - missing closing bracket' };
    }
    return { valid: false, error: (e as Error).message };
  }
}
```

---

## 九、落地优先级

| 优先级 | 任务 | 说明 |
|--------|------|------|
| **P0-立即** | 文件级截断预检 + 字段级截断检测 | 成本极低，拦截致命错误 |
| **P1-本迭代** | P45(跨页拼接) + P48(多选推断) | 408真题中最常见的隐性错误源 |
| **P2-回归增强** | 为P45-P50添加单元测试用例 | 确保测试覆盖扩展后的边界场景 |
| **P3-持续** | P46(伪表格) + P47(LaTeX环境) + P49(图片) + P50(字符映射) | 按需实现 |
