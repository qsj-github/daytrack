# AI 辅导统一化设计（下线独立「知识问答」页）

- 日期：2026-09-13
- 状态：待用户审阅
- 关联：无前置依赖；与「错题复盘驾驶舱」改造并行进行

## 1. 背景与问题

当前 AI 能力散落在 3 处，定位互相打架：

| 现有功能 | 位置 | 后端端点 | 问题 |
|---|---|---|---|
| AI 辅导浮窗 `AIChatPanel` | 练习页右下角浮动按钮 | `/api/rag/explain`(explain) | 已经是"题目锚定辅导"，但入口是右下角不显眼圆点 |
| 知识问答页 `KnowledgeQAPage` | 学习资源聚合页第 4 卡 | `/api/rag/chat`(非流式) | **定位错**：通用问答，与刷题/错题无关，冗余且弱于浮窗 |
| 章节答疑 `ChapterQADrawer` | 教材学习页侧栏 | `/api/rag/chat`(流式) | context 锚定到章节，但属"问答"性质，UI 单独一套 |

用户反馈两个核心问题：

1. **入口不够明显** —— 知识问答被埋在聚合页第 4 张卡。
2. **功能设计错位** —— 应该是"辅助解析 / 错题"，不是"通用问答"。

## 2. 目标与非目标

### 目标

- 下线独立的通用「知识问答」页，把 AI 能力收敛为**题目锚定的 AI 辅导**。
- 统一成**一个右滑抽屉组件**，覆盖 4 个场景。
- 解析升级为**分步引导式解析 + 考点定位**，对齐竞品（Khanmigo 苏格拉底式、作业帮/考霸"先讲考点再解题"）。

### 非目标（本轮不做）

- 举一反三变式题生成（需新增后端生成接口，暂缓）。
- 通用自由问答兜底（随知识问答页一起下线）。
- 错因诊断的可视化重构（现有后台自动诊断 `ragExplainDiagnose` 维持不动，不在本轮范围）。
- 语音 / 动态板书等多模态能力。

## 3. 已拍板的设计决策

| 决策项 | 结论 |
|---|---|
| 定位形态 | 统一成题目锚定 AI 辅导，下线独立问答页 |
| 核心能力 | 分步引导式解析 + 考点定位 |
| 入口场景 | 练习页、错题复盘、教材章节、模考主观题自评（全 4 个） |
| 呈现方式 | 统一右滑抽屉 |
| 分步引导 | 含后端 `/api/rag/explain` prompt 改造 |
| 考点跳转 | 点击考点 chip 跳知识图谱并聚焦节点 |

## 4. 组件架构

把 `AIChatPanel` 重构为统一的 `AITutorDrawer` 组件，一套抽屉骨架（头部 / 消息流 / 输入栏 / 流式渲染 / 额度错误 / 流式失败降级 / KaTeX 渲染）全复用，按 `context` 分两种形态：

| 形态 | context 内容 | 后端端点 | 场景 |
|---|---|---|---|
| `question` | 题面 + 选项 + 答案 + 用户作答 + 章节 + subject | `/api/rag/explain`(SSE, mode=explain) | 练习页 / 错题复盘 / 模考主观题 |
| `chapter` | subject + nodeId | `/api/rag/chat`(SSE) | 教材章节 |

区分逻辑：

- `question` 型：头部显示"正在讨论第 N 题"；空态推荐 prompts 为"分步带我解这道题""这道题的考点是什么"；解析完成后渲染考点 chips。
- `chapter` 型：头部显示"本节问答"；空态 prompts 为章节相关引导；无考点 chips（无具体题目）。

### 组件接口（草案）

```ts
type TutorContext =
  | { type: 'question'; question: PracticeQuestion; userAnswer?: string; chapter?: string; subject?: string }
  | { type: 'chapter'; subject: string; nodeId: string };

interface AITutorDrawerProps {
  context: TutorContext | null;
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
  // chapter 型支持 inline 侧栏模式（吸收 ChapterQADrawer 的 collapsed 行为）
  variant?: 'floating' | 'inline';
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}
```

## 5. 能力升级

### 5.1 分步引导式解析（后端 + 前端）

**后端** `backend_rag/llm_service.py` 的 `rag_explain`：把现有 `requirements`（"复述答案为什么对 + 300 字"）改为苏格拉底式分步引导：

1. 先一句话点明本题考点。
2. 给出解题思路框架，关键推导步骤留白，引导用户自己思考。
3. 分步展开（≤3 步），每步后停下等待追问。
4. 不直接给出"为什么对"的完整结论，除非用户明确追问答案。
5. 保留来源标注（`[教材:章节]` / `[真题:年份]`）。

**前端**：`AITutorDrawer` 的 `SUGGESTED_PROMPTS` 改为分步引导风格；`buildExplainQuestion` 保持不变（仍传原题 + 最近 3 轮历史 + 当前输入）。

### 5.2 考点定位

`question` 型解析时，前端并行调用现有 `mapWithRAG(question, ragService)` 获取考点 `nodeId`（含置信度、source），非阻塞。解析完成后在最近一条 assistant 消息下方渲染考点 chips：

- chip 文案：考点名称 + 置信度（`KnowledgePoint` 只含 `nodeId`，需复用知识图谱节点数据的 `label` 把 `nodeId` 解析为可读名称；无名称映射时降级显示 `nodeId` 或省略该 chip）。
- 点击 -> 跳知识图谱页并聚焦对应 node（复用图谱路由，新增 `nodeId` 聚焦参数）。
- `mapWithRAG` 失败或返回空时静默不渲染 chips（降级不报错）。

## 6. 四场景入口集成

1. **练习页**：现有右下角浮动按钮强化 —— 加"AI 辅导"文案 + `Sparkles` 微动效，首开脉冲提示保留；点击注入当前题。
2. **错题复盘页**：每条错题 / 复盘队列卡片加「AI 解析」入口，注入该错题 + 用户错误答案 + 错因。
3. **教材章节**：`ChapterQADrawer` 替换为统一抽屉 `chapter` 型（`variant='inline'` 保留侧栏位置 / 收起行为）。
4. **模考主观题自评**：AI 评分按钮旁加「问扣分点 / 怎么改」，注入大题题干 + 用户答案。

## 7. 删除 / 迁移清单

- 删除 `src/pages/KnowledgeQAPage.tsx`、`src/pages/__tests__/KnowledgeQAPage.test.tsx`。
- `src/App.tsx` 移除 `/knowledge-qa` 路由；`src/constants/routes.ts` 移除 `KNOWLEDGE_QA`。
- `src/pages/LearningHubPage.tsx` 移除"知识问答"卡片（聚合页剩 3 卡）。
- 删除 `src/services/aiWithRAG.ts` 的 `answerKnowledgeQuestion`（该文件如无其它导出则整文件删除）。
- 删除 `src/services/qaHistoryService.ts`；`src/types/index.ts` 的 `QARecord` 类型；`src/lib/db.ts` 的 `qaHistory` 表（新增 schema v25 迁移）。
- 合并后删除 `src/components/textbook/ChapterQADrawer.tsx` 及其测试。
- `src/services/rag/ragKnowledgeMapper.ts`、`streamService.ts` 的 `ragChat`/`streamChat` 保留（`chapter` 型仍用）。

## 8. 后端改动

- `backend_rag/llm_service.py::rag_explain`：仅改 `requirements` prompt 为分步引导（见 5.1），不改端点签名 / 数据流。
- 同步更新 `backend_rag/test_llm_prompts.py`、`backend_rag/test_explain_endpoint.py` 中与旧 prompt 文案 / 输出格式相关的断言。

## 9. 数据流

```
[question 型]
用户点入口 -> 打开 AITutorDrawer(context=question)
  ├─ streamExplain(question, subject, {onToken/onDone/onError}, signal)  -> 流式渲染 answer + sources
  └─ mapWithRAG(question, ragService)（并行，非阻塞）-> knowledgePoints -> 答案完成后渲染考点 chips
考点 chip 点击 -> navigate(知识图谱) + focus(nodeId)

[chapter 型]
用户点入口 -> 打开 AITutorDrawer(context=chapter)
  └─ streamChat(query, subject, history, callbacks) -> 流式渲染 answer（+ sources）
```

## 10. 测试策略（TDD）

1. `AITutorDrawer`：上下文多态（question 渲染考点 chips + "正在讨论第 N 题"/ chapter 不渲染 chips + "本节问答"）。
2. 考点 chips：`mapWithRAG` 成功 -> 渲染 chips；点击 -> 触发知识图谱路由跳转（mock）；`mapWithRAG` 失败/空 -> 不渲染且不报错。
3. 四场景入口：练习页 / 错题复盘 / 教材章节 / 模考主观题各自拉起抽屉并注入正确 context。
4. 删除验证：`/knowledge-qa` 路由不再渲染 `KnowledgeQAPage`；LearningHub 无"知识问答"卡。
5. 迁移现有 `AIChatPanel` / `ChapterQADrawer` 测试；后端 `rag_explain` prompt 输出格式断言同步更新。

## 11. 风险与权衡

- **后端 prompt 改动影响现有 AI 辅导输出**：需在 `rag_explain` 增加测试断言新格式（分步而非 300 字总结），并保留来源标注能力，避免回归。
- **`chapter` 型与 `question` 型共用抽屉**：两者端点 / context 不同，需在组件内清晰分支，避免把 explain 逻辑混入 chapter 路径。
- **IndexedDB 迁移 v25 删表**：需确认无其它代码读 `qaHistory`，迁移时做向后兼容（旧版本数据保留或惰性删除，待实现时定）。