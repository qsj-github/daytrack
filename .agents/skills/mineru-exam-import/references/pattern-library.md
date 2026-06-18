# Pattern Library 参考

MinerU OCR 数据异常模式库完整参考。

## 模式定义

### P01-MISSING-OPTIONS: 选项缺失

**检测条件**: 选择题选项 < 4 个
**严重度**: warning
**修复策略**: merge-existing（从已有数据合并）

```typescript
detect: (q) => q.type === 'choice' && opts.length > 0 && opts.length < 4
```

### P02-MISSING-ANSWER: 答案缺失

**检测条件**: 选择题答案为空
**严重度**: error
**修复策略**: merge-existing

```typescript
detect: (q) => q.type === 'choice' && !answer
```

### P03-OPTION-A-IN-QUESTION: 选项A嵌入题干

**检测条件**: 题干末尾有 `A.xxx` 或 `A 仅X`，且选项中无A开头
**严重度**: warning
**修复策略**: manual

### P04-HTML-TABLE-IN-BLOCKS: HTML表格未结构化

**检测条件**: contentBlocks 中有 `type: 'table'` 且含 `html` 字符串
**严重度**: info
**修复策略**: auto（标记，不实际修复）

### P05-MERMAID-IN-BLOCKS: Mermaid图表

**检测条件**: contentBlocks 中有 `language: 'mermaid'` 的代码块
**严重度**: info
**修复策略**: auto

### P06-ESSAY-NO-ANSWER: 综合题无答案

**检测条件**: short-answer/essay 类型答案为空
**严重度**: info（正常现象，源PDF不含解析）

### P07-EXTRA-WHITESPACE: 多余空白

**检测条件**: 题干含连续空格或行尾空白
**严重度**: info
**修复**: 压缩连续空格，移除行尾空白

### P08-ADJACENT-TEXT-BLOCKS: 相邻文本块

**检测条件**: contentBlocks 中有连续 text 类型块
**严重度**: info

### P09-ANSWER-FORMAT: 答案格式异常

**检测条件**: 答案以 `[A-D].` 开头且长度 > 2
**严重度**: warning
**修复**: 提取首字母

```typescript
fix: (q) => ({ ...q, answer: answer.charAt(0) })
```

### P10-NON-OPTIONS-HAS-OPTIONS: 非选择题含选项

**检测条件**: 非 choice/multi-choice 类型但 options 不为空
**严重度**: warning
**修复**: 清空 options

### P11-ID-PREFIX: ID前缀不一致

**检测条件**: ID 以 `mineru-` 开头
**严重度**: warning
**修复**: 替换为 `exam-` 前缀

### P12-EXAM-INSTRUCTIONS: 考试说明误识别

**检测条件**: 题干匹配考试说明模式
**严重度**: error
**修复策略**: manual（需删除或标记无效）

匹配模式:
- `答题前,考生须在`
- `考生须在试题册指定位置上`
- `考试结束,将答题卡`
- `选择题的答案必须涂写在答题卡`
- `填(书)写部分必须使用`
- `考生须把试题册上的`

### P13-OPTIONS-EMBEDDED: 选项嵌入题干

**检测条件**: 题干含 `[A] [B]` 格式选项，options 为空
**严重度**: warning
**修复**: 提取选项，设置 type 为 choice

```typescript
// 提取 [A] [B] [C] [D] 格式
const optionPattern = /\[([A-D])\]\s*([^[]+?)(?=\s*\[[A-D]\]|$)/g;
```

### P14-WRONG-TYPE: 题型标记错误

**检测条件**: short-answer 类型但题干含选项标记
**严重度**: warning
**修复策略**: manual

### P15-ENGLISH-OPTIONS: 英语选项格式

**检测条件**: 选项以 `[A]` 格式而非 `A.` 格式
**严重度**: info
**修复**: 标准化为 `A.` 格式

### P16-QUESTION-SHORT: 题干过短

**检测条件**: 题干长度 < 10 字符
**严重度**: warning
**修复策略**: manual

### P17-DUPLICATE-ID: 重复ID

**检测条件**: 同一试卷中ID重复
**严重度**: error
**修复策略**: manual
**注意**: 需在批量处理时检测，单题检测跳过

## 数据层补充模式

### D01-ANSWER-EXPLANATION-DUPLICATE: 答案与解析重复

**检测条件**: `answer === explanation`（逐字节相同）
**严重度**: error
**修复**: explanation 设为 null
**原因**: MinerU OCR 对简答题（short-answer）没有"答案"/"解析"结构区分，源文整块内容就是答案。原始导入时同一段文字被填入两个字段。
**案例**: 2022真题 Q43/Q45/Q46/Q47（Q44 已正确：answer=42字符，explanation=336字符）
**规则**: explanation 必须提供 answer 之外的额外信息（推导过程、原理分析），否则为 null

## 渲染层修复模式

> 数据层模式（P01-P17）修复 JSON 源数据；以下模式修复前端组件渲染问题。

### R01-ANSWER-NO-KATEX: 答案未走 KaTeX 渲染

**文件**: `src/components/PracticeCard.tsx`
**现象**: 简答题答案中的 `$F_{15}$`、`$$OF=\overline{A_{15}}\cdot...$$` 等 LaTeX 公式以原始文本显示
**原因**: 使用 `{question.answer}` 纯文本插值，未经过 `renderMathHtml()` 处理
**修复**: `<div dangerouslySetInnerHTML={{ __html: renderMathHtml(question.answer) }} />`
**验证清单**: 所有使用答案/解析文本的组件必须通过 `renderMathHtml()` 渲染：
- PracticeCard（答案、解析）— 已修复
- WrongRecordCard（题目、用户答案、正确答案、解析）— 已正确
- WrongNoteDashboard（所有文本字段）— 已正确
- QuestionPage（解析）— 已正确
**测试**: `src/utils/__tests__/mathHtml.test.ts` 含 Q43 答案内容测试（`\overline`、`\cdot`、`$2^4=16$`）

### P19-MULTI-IMAGE-MISSING: 多图题目遗漏图片

**检测条件**: 题干提及多个图（如"题45(a)图"和"题45(b)图"），但 `relatedImages` 数组长度 < 2
**严重度**: error
**修复策略**: manual（需补充遗漏的图片到 `relatedImages` 和题干 HTML）
**原因**: MinerU content_list_v2 中，同一题目的图片可能分布在不同页面。当图片块类型为 `table`（含 `image_source`）时，`mineru_parser.py` 只提取 HTML 表格内容，忽略 `image_source` 路径。而 `fix_2022_exam.cjs` 的 `imgMap` 仅映射了 `type: "image"` 的块，遗漏了 `type: "table"` 块中的图片。
**案例**: 2022真题 Q45 — 题45(a)图（流程图）和题45(b)图（表格），`imgMap` 只映射了流程图，遗漏了表格图片 `f3678948...jpg`
**修复步骤**:
1. 从 MinerU images 目录复制遗漏图片到 `public/data/exams/{examId}/imgs/`
2. 在 `fix_2022_exam.cjs` 的 `imgMap` 中补充遗漏图片文件名
3. 在 exam JSON 的 `relatedImages` 数组中添加遗漏图片路径
4. 在 exam JSON 的 `question` 字段中添加遗漏图片的 `<img>` 标签
5. 更新 `imageStatus` 为 `"has_image"`

### P20-IMAGE-QUESTION-MISMATCH: 图片与题目不匹配

**检测条件**: 题目 `<img>` 标签引用的图片文件内容与题目描述不符（如链表题引用了波形图）
**严重度**: error
**修复策略**: manual（需人工核实图片内容并重新分配）
**原因**: 图片从 PDF 按页面顺序提取并按序号命名（如 `img_2021_01.jpg` ~ `img_2021_24.jpg`），但 JSON 中的图片引用也是按题目序号顺序分配，未验证图片实际内容。当 PDF 中图片出现顺序与题目顺序不一致时，就会导致图片-题目错位。
**案例**: 2021真题 — 图片按 PDF 页面顺序提取（01=差分曼彻斯特波形、02=TCP图、03=二叉树...），但 JSON 中 Q1→01、Q6→02、Q7→03... 按题目序号顺序引用，导致所有图片错位。
**正确命名规范**: 使用 `img_q{questionNumber}_{index}.jpg` 格式（如 2022真题的 `img_q7_1.jpg`），确保图片名直接关联题目编号。
**修复步骤**:
1. 逐一查看每张图片内容，确认其对应的题目
2. 修改 exam JSON 中 `<img>` 标签的 `src` 属性为正确图片
3. 修改 `relatedImages` 数组为正确图片路径
4. 验证修复后的映射关系

## 添加新 Pattern

1. 在 `mineruPatternLibrary.ts` 中定义 pattern
2. 添加到 `ALL_PATTERNS` 数组
3. 在 `mineruImport.test.ts` 中添加测试用例
4. 更新此文档

### P29-EXPLANATION-TRUNCATED: 解析截断

**检测条件**: 选择题explanation非空但末尾无句号/完整终止符，且长度<50字符
**严重度**: warning
**修复策略**: manual（需从MinerU markdown恢复完整解析）
**原因**: MinerU OCR在页面边界处截断文本
**案例**: 2021真题 Q008 "Dijkstra 算法每次选"、Q013 "对于 x 和"、Q020 "实现主机和外部设备之"、Q027 "是否用完，如果用完，"

### P30-OCR-CHARACTER-SUBSTITUTION: OCR字符替换错误

**检测条件**: 题干或选项中出现常见OCR字符替换：1↔I、0↔O、又↔叉、选↔地 等
**严重度**: warning
**修复策略**: auto（正则替换已知模式）
**常见模式**:
- `1/0` → `I/O`（如"中断1/0方式"→"中断I/O方式"）
- `Oms` → `0ms`（如"Oms时刻"→"0ms时刻"）
- `三又树` → `三叉树`
- `物理选计` → `物理地址`
- `CLOSE\_WAIT` → `CLOSE_WAIT`（转义下划线）

### P31-QUESTION-TEXT-DUPLICATE: 题干文本重复

**检测条件**: question字段中同一段落出现两次（前半≈后半）
**严重度**: error
**修复策略**: auto（deduplicateRepeatedText函数已实现）
**原因**: MinerU扫描时重复识别同一区域
**案例**: 2021真题 Q041 — 整段题干+代码块重复

### P32-OPTION-FORMAT-INCONSISTENT: 选项格式不一致

**检测条件**: 选项前缀不统一（混合使用"A."、"A、"、"A "等）
**严重度**: info
**修复策略**: auto（标准化为"A. "格式）

### P33-ESSAY-EXPLANATION-EQUALS-ANSWER: 简答explanation等于answer

**检测条件**: essay/short-answer类型，explanation === answer（逐字节相同）
**严重度**: info
**修复策略**: 清空explanation（D01已覆盖此场景）
**原因**: MinerU导入器对简答题未区分answer/explanation，将同一段内容填入两个字段
**案例**: 2022真题 Q041-Q047全部有此问题

### P34-IMAGE-STATUS-INCONSISTENT: imageStatus与实际不一致

**检测条件**: question含`<img>`标签或relatedImages非空，但imageStatus为"no_image"
**严重度**: info
**修复策略**: 更新imageStatus为"has_image"
**案例**: 2022真题9题有图片但标记no_image

### P35-MISSING-SOURCE-FIELD: 缺少source字段

**检测条件**: 题目对象无source字段
**严重度**: info
**修复策略**: 由enrichQuestion层自动补充为'exam'或'textbook'

### P36-OPTION-ESCAPED-UNDERSCORES: 选项含转义下划线

**检测条件**: 选项文本中含 `\_` 转义下划线（如 `CLOSE\_WAIT`）
**严重度**: warning
**修复策略**: auto — 将 `\_` 替换为 `_`
**原因**: OCR/MinerU导出时对下划线进行了JSON转义
**案例**: 2021真题 Q038 — 选项 `CLOSE\_WAIT` → `CLOSE_WAIT`（已修复）

### P37-EXPLANATION-RELATIVE-IMG-PATH: 解析中图片使用相对路径

**检测条件**: explanation字段中`<img>`标签的src使用相对路径 `imgs/...` 而非绝对路径 `/data/exams/...`
**严重度**: warning
**修复策略**: auto — 将 `imgs/` 替换为 `{imageDir}/imgs/`
**原因**: MinerU导出时使用相对路径，但前端需要绝对路径才能正确加载
**案例**: 2021真题 Q001/Q004/Q005/Q006/Q009/Q011/Q037/Q038 — 解析中`imgs/img_in_image_box_*.jpg`需转换为绝对路径（已通过`resolveRelativeImgPaths`在运行时处理）

### P38-EXPLANATION-SECTION-HEADER: 解析包含试卷章节标题

**检测条件**: explanation字段末尾包含 `## 二、` 或 `综合应用题` 等试卷章节分隔标题
**严重度**: warning
**修复策略**: auto — 移除解析末尾的章节标题行
**原因**: OCR提取时将试卷的章节分隔标题误入上一题的解析文本
**案例**: 2021真题 Q040 — 解析末尾多出 "## 二、 综合应用题"（已修复）

### P39-ESSAY-IMG-DUPLICATION: 简答题图片重复渲染

**检测条件**: essay类型题目同时有`<img>`在question文本和`relatedImages`数组
**严重度**: warning
**修复策略**: auto — `stripDuplicateImgTags()`移除question中的`<img>`，由`relatedImages`统一渲染
**原因**: 简答题的`<img>`在question文本中会被`parseRawContentBlocks()`提取为contentBlock，同时`relatedImages`也会渲染，导致重复
**注意**: PracticeCard必须对essay类型也渲染`relatedImages`（不能仅在sub-question split路径中渲染）

### P40-EXPLANATION-IMG-AS-TEXT: 解析中img标签显示为原始HTML文本

**检测条件**: explanation字段含`<img>`标签，渲染后显示HTML属性为可见文本
**严重度**: error
**修复策略**: 将`<img>`从explanation移至`relatedImages`数组，使用绝对路径
**根因**: `renderMathHtml()`白名单机制在某些边界情况下未正确保留`<img>`标签，浏览器将HTML属性显示为原始文本
**案例**: 2021真题 Q001/Q004/Q005/Q006/Q009/Q011/Q038
**关键教训**: explanation中不应包含`<img>`标签。所有图片应通过`relatedImages`数组渲染。

### P41-ESSAY-IMG-TEXT-AND-RI: 简答题question文本和relatedImages同时含图导致重复

**检测条件**: essay类型question文本含`<img>`且`relatedImages`非空，指向同一图片
**严重度**: error
**修复策略**: 移除`relatedImages`（图片已在question文本中由contentBlocks渲染）
**根因**: `stripDuplicateImgTags()`移除question中的`<img>`后，`relatedImages`在PracticeCard line 279单独渲染，造成重复。移除`relatedImages`后，`<img>`保留在question文本中，由contentBlocks+essay image path正确渲染。
**案例**: 2021真题 Q47 — question含`<img>`网络拓扑图+`relatedImages`同图→重复。移除`relatedImages`修复。

### P42-LATEX-UNWRAPPED: LaTeX公式未用$...$包裹

**检测条件**: 文本含`\frac`、`\sqrt`、`\sum`、`\int`等LaTeX命令但未被`$...$`或`$$...$$`包裹
**严重度**: warning
**修复策略**: auto — 将裸LaTeX表达式用`$...$`包裹
**原因**: OCR/MinerU导出时LaTeX公式丢失了定界符
**案例**: 2022真题 Q47 — `\frac{64 \times 8}{100 \times 10^6}`未包裹→显示为原始文本（已修复）

### P43-EXAM-INSTRUCTION-NOISE: 考试说明被误识别为题目

**检测条件**: 题目文本匹配考试说明模式：`考生须把`、`试卷条形码`、`答题前`、`考试结束`、`选择题的答案必须`、`写部分必须`、`以下信息考生`、`填写部分`
**严重度**: error
**修复策略**: 在解析阶段过滤，不导入为题目
**原因**: MinerU将PDF中的考试说明区域误识别为选择题(编号为1-5)
**案例**: 2020年 — Q001/Q002是考试说明噪音，正确题数应为46(39选择+7简答)而非47

### P44-ESSAY-ANSWER-EQUALS-EXPLANATION: 简答题answer与explanation相同

**检测条件**: essay类型，answer非空且explanation非空且answer===explanation
**严重度**: info
**修复策略**: 清空explanation(explanation=null)，只保留answer
**原因**: 简答题的答案就是解析内容，前端只需显示answer即可，避免重复
**案例**: 2009-2020年每年7道简答题均存在此问题（已全部修复）

### P45-CROSS-PAGE-MERGE: 跨页文本拼接

**检测条件**: 相邻文本块末尾无标点且下一块首字符非题号，或包含页眉页脚噪音
**严重度**: warning
**修复策略**: auto — 自动merge并去除页眉页脚噪音
**原因**: MinerU按页输出JSON时，长题目刚好跨越两页，导致文本被截断
**案例**: 题干末尾为"因此该算"而非"因此该算法..."，需合并后续文本块

### P46-PSEUDO-TABLE: 伪表格重建

**检测条件**: 连续多行匹配 `^\s*\w+\s+[\d\.]+\s+` 等对齐模式（≥3行）
**严重度**: info
**修复策略**: auto — 强制转为结构化options或table块
**原因**: 复杂排版表格被MinerU解析为纯文本，丢失结构信息
**案例**: 综合应用题中的子表格或带边框的参数表

### P47-LATEX-ENV-COMPLETE: LaTeX环境完整性

**检测条件**: `\begin{xxx}` 无对应 `\end{xxx}`，或begin/end数量不匹配
**严重度**: error
**修复策略**: auto — 从上下文补全或降级为纯文本
**原因**: OCR识别漏掉结束标签，导致后续所有公式渲染崩溃
**案例**: `\begin{aligned}` 缺少 `\end{aligned}`，导致KaTeX报错阻塞页面

### P48-MULTI-CHOICE-INFERENCE: 多选题特征推断

**检测条件**: 答案字段包含≥2个字母（如"ABD"）但type为choice
**严重度**: warning
**修复策略**: auto — 自动修正type为multi-choice
**原因**: 原题标注"（多选）"被OCR识别为乱码或遗漏，导致多选被误判为单选
**案例**: 答案"ABD"但type=choice → 修正为type=multi-choice

### P49-IMAGE-VALIDATION: 图片完整性校验

**检测条件**: base64长度不是4的倍数或无法正常decode
**严重度**: error
**修复策略**: manual — 从原始HTML重新提取
**原因**: MinerU输出的base64字符串过长，写入JSON时被Node.js stream截断
**案例**: 图片数据显示为损坏的base64，无法正常渲染

### P50-UNICODE-PUA: 私有区字符映射

**检测条件**: 文本包含Unicode Private Use Area字符（U+E000-U+F8FF）
**严重度**: warning
**修复策略**: auto — 替换为标准LaTeX/Unicode
**原因**: OCR使用了私有编码映射数学符号或箭头，显示为方框□
**案例**: 特殊符号如→、←、≥、≤等被映射到PUA区域

### P51-LATEX-FLOOR-CEILING: LaTeX floor/ceiling函数未转换

**检测条件**: 文本包含`\left\lfloor`或`\right\rfloor`或`\left\lceil`或`\right\rceil`
**严重度**: warning
**修复策略**: auto — 转换为⌊...⌋或⌈...⌉符号
**原因**: LaTeX的floor/ceiling函数命令未被转换为Unicode符号
**案例**: 2019年Q47、2015年Q46、2010年Q14中的取整公式

### P52-LATEX-TEXT-COMMAND: LaTeX text命令未转换

**检测条件**: 文本包含`\text{...}`命令
**严重度**: warning
**修复策略**: auto — 转换为`\mathrm{...}`
**原因**: `\text{...}`在某些渲染器中不支持，需转换为`\mathrm{...}`
**案例**: 公式中的中文文本标注

### P53-QUESTION-CONTAMINATION: question字段混入答案表格/解析

**检测条件**: question字段包含答案表格（`<tr><td>N.</td><td>X</td>`）、解析标题（`## N. 解析:`）、年份标记（`# 20XX年`）等非题目内容
**严重度**: error
**修复策略**: auto — 截断到答案表格/解析标题之前
**原因**: OCR解析时文本截断，将后续内容（答案表格、解析）错误拼接到题目中
**案例**: 2009-2019年所有Q47的question字段都混入了选择题答案表格和解析内容
**影响范围**: 2009-2020年共11年，每份试卷最后一题（Q47）均受影响，共修复266道题目

## 截断检测机制

### 字段级截断 (Field Truncation)

**现象**: explanation或question字段内容完整，但末尾突然中断在一个词中间
**根因**: MinerU单条文本块有最大长度限制，或JSON序列化时buffer溢出
**检测**: 检查所有text字段是否以中文汉字/英文单词中间结尾（正则 `/[\u4e00-\u9fa5a-zA-Z]$/` 且后文无标点）
**修复**: 回溯MinerU原始markdown，按位置偏移量重新截取完整段落

### 数组级截断 (Array Truncation)

**现象**: 选择题只有A/B/C三个选项，D选项完全消失
**根因**: D选项与下一题题干在同一文本块，被题号正则切割时误伤
**检测**: 当options.length===3且下一题question开头含 "D." / "D、" / "(D)" 时触发
**修复**: 从下一题question中提取D选项回填，并清理下一题question的前缀

### 文件级截断 (File Truncation)

**现象**: JSON文件末尾不完整，最后一个对象缺少闭合括号，导致整个文件parse失败
**根因**: 写入进程被kill或磁盘满
**检测**: 导入前增加JSON完整性预检（try-catch parse + 检查文件尾是否为 ] 或 }）
**修复**: 自动定位最后一个完整对象，截断损坏部分并记录warning，避免整批导入失败
