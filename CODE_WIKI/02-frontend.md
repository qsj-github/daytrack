# 02 · 前端（React SPA）

## 1. 入口与路由

- **入口**：[main.tsx](../src/main.tsx) — 引入全局样式 + KaTeX 样式，安装全局错误上报 `installErrorReporter()`，挂载 React。
- **路由**：[App.tsx](../src/App.tsx) — `BrowserRouter` + `MasterLayout`（侧边栏 + 顶栏）+ `AuthGuard`。重型页面全部 `lazy()` 分包加载。全局 `ErrorBoundary` 采集渲染期异常并上报。

页面清单（`src/pages/`）：

| 页面 | 职责 |
| --- | --- |
| `HomePage` | 首页/学习看板 |
| `PracticePage` / `PracticeResultPage` | 刷题与结果页 |
| `WrongNoteSummaryPage` / `WrongQuestionAnalysis` | 错题本/错因分析 |
| `BreakthroughPage` | 突破页（弱项攻坚） |
| `KnowledgeGraphPage` | 知识图谱 |
| `TextbookPage` | 教材阅读（PDF.js iframe） |
| `KnowledgeQAPage` | RAG 知识问答 |
| `MockExamPage` | 模考 |
| `TasksPage` | 任务看板 |
| `DashboardPage` | 数据仪表盘 |
| `FlashcardPage` | 记忆卡复习 |
| `MaterialsPage` / `MaterialDetailPage` | 资料库 |
| `DocPage` / `LearningHubPage` / `StatsPage` / `AdminDashboard` / `ProfilePage` / `SettingsPage` / `LoginPage` / `PrivacyPage` | 文档/学习中心/统计/管理/我的/设置/登录/隐私 |

## 2. 状态管理（Zustand stores）`src/store/`

所有 store 在对应 GETTER/ACTION 上统一管理本地 IndexedDB 与内存态。

| Store | 核心状态 | 关键 Action |
| --- | --- | --- |
| `useAuthStore` | `currentUser`、`isAuthenticated`、`isPaid` | `login`、`register`、`logout`、`verifySession` |
| `usePracticeStore` | 刷题模式、题目队列、结果、计时、书签 | 章节/考试练习启动、`finishPractice`、恢复/重置 |
| `useWrongNoteStore` | `records`、`plans`、`genes`、`activeSession` | `fetchRecords`、`markAsReviewed`、`processWrongAnswer`、`deleteRecord`/`undoDelete` |
| `useStudyProgressStore` | 学科/章节/知识点掌握度 | 进度计算、章节覆盖更新 |
| `useTaskStore` | 任务、标签、看板 | 任务 CRUD、看板流转 |
| `useCheckinStore` | 打卡记录 | 每日打卡、streak 计算 |
| `useScoringStore` | `scoring`、`scoreResults` | `scoreEssay`（防重复 + 缓存 + 写回 SM-2 字段） |
| `useMaterialStore` | 学习资料 | 资料 CRUD、筛选 |
| `useTextbookStore` | 教材章节 | 章节树、阅读进度 |
| `useQuestionMarkStore` / `useQuestionNoteStore` | 题目标记/笔记 | 标记/笔记 CRUD |
| `useThemeStore` / `useSettingsStore` | 主题/设置 | 明暗切换、偏好持久化 |
| `usePageStore` / `useFeatureLinkStore` / `useUserPreferenceStore` | 页面/功能跳转/偏好 | — |

> 认证持久化 key：`daytrack-auth`（仅存 UI 态，不含敏感令牌）。

## 3. 核心领域服务 `src/services/`

### 3.1 基础层
- **`api.ts`** — 统一 HTTP 封装：`get/post/put/delete`、`me`、`scoreEssay`；`credentials:'include'`，携带 HttpOnly Cookie，失败 Error 带 `status`。
- **`ai.ts`** — `callAI` + `extractJsonFromResponse`，AI 调用入口与 JSON 解析。

### 3.2 刷题与复习
- **`sm2Service.ts`** — `calculateEF`、`calcInterval`、`calculateNextReview`（SM-2 间隔重复算法）。
- **`intervalService.ts`** — `getUrgencyMultiplier`、`getErrorCompression`、`adjustInterval`（叠加考期紧迫与错因压缩修正）。
- **`qFactorService.ts`** — 题目难度/质量因子。
- **`adaptiveReviewService.ts`** — 自适应复习调度（结合掌握度/弱项）。

### 3.3 错题与诊断
- **`errorGeneService.ts`** — `analyzeErrorGenes`、`createErrorGeneTags`、`createWeaknessPlan`。
- **`errorDiagnosisService.ts`** — `classifyErrorGene`（行为信号规则引擎，必要时 LLM 兜底）。
- **`rootCauseService.ts`** — `findRootCause`（知识 DAG + BFS 薄弱点溯源）。
- **`weaknessPlanService.ts`** — `evaluateWeaknessPlan`、`getWeaknessPlansDueForPush`（三阶段状态机）.
- **`aiOfflineQueue.ts`** — 诊断重试队列（localStorage，按 recordId 去重）。

### 3.4 模考
- **`mockExamService.ts`** — `generateExamPaper`、`selectStaticQuestions`（智能组卷，仅客观题）。
- **`mockExamResultService.ts`** — `saveExamResult`、`getExamHistory`、`getLatestUnfinished`（真题整卷自评进度续评）。

### 3.5 知识图谱
- **`knowledgeGraphService.ts`** — `calcChapterMastery`（正确率+覆盖率+遗忘曲线）。

### 3.6 RAG
- **`rag/ragService.ts`** — `search`、`batchSearch`、`addDocuments`、`retrieveContext`。
- **`rag/ragCache.ts`** — `get/set/delete/clear/clearExpired/getStats`（独立 Dexie 库 `DayTrackRAGCache`，5 分钟 TTL）。
- **`rag/streamService.ts`** — SSE 流式消费。
- **`ragKnowledgeMapper.ts` / `knowledgeMappingService.ts`** — knowledge entries ↔ RAG 结果映射。

### 3.7 同步（Outbox）
- **`sync/practiceSync.ts`** — `flushPendingSync`、`retryFailedSync`：pending → 100 条/批、6.5s 间隔上报、按 429/4xx 区分瞬态与毒丸。
- **`sync/syncPayload.ts`** — 线格式转换：`client_id` = 本地记录 id（服务端幂等去重）。
- **`localDataMerge.ts`** — 登录后本地未登录数据合并。

### 3.8 其它
- `statsService.ts` — 统计；`subjectConstants.ts` — 科目 ID 统一助手（`toSubjectName`/`toSubjectId`/`isExam408*`）；`textbookService.ts` — 教材；`reminderService.ts` — 复习提醒；`errorReporter.ts` — 前端错误上报；`codeExecutionService.ts`、`pdfAnnotationService.ts`、`contentExtractor.ts`、`qaHistoryService.ts`、`round2RecommendationService.ts`、`difficultyService.ts`、`aiExplanationService.ts` / `aiExplanationWithRAG.ts` / `aiWithRAG.ts` / `aiHintService.ts`。

## 4. 数据层 `src/lib/db.ts`（IndexedDB/Dexie）

- 数据库：`DayTrackDB`，**24 个 schema 版本，25 张表**。
- 表清单：`users / tasks / tags / pages / docPageContents / materials / learningPaths / settings / knowledgeEntries / practiceRecords / knowledgeProgress / errorGenes / weakPlans / practiceSessions / aiExplanations / subjectProgress / questionNotes / featureLinks / questionMarks / checkins / pdfAnnotations / qaHistory / essayScores / chapterProgress / textbookCache / mockExamResults`（结构见 [06-数据库](06-database.md)）。

## 5. 页面/交互组件要点

- **`PracticeCard.tsx`** — 刷题卡片，`BlockRenderer` 渲染题型，KaTeX 公式，表格/详情折叠。
- **`Sidebar.tsx`** — 主导航；**`AuthGuard.tsx`** — 登录守卫；**`OfflineBanner.tsx`** — 断网提示。
- **`TaskBoard`/`TaskKanban`/`TaskList`** — @dnd-kit 拖拽看板。
- **`KnowledgeGraph.tsx`** — @antv/g6 知识图谱。
- **`SelfGradingPanel.tsx`** — 真题大题自评对答案。
- **`PdfViewerPanel.tsx`** — 内嵌 PDF.js 阅读器。
- **`./ai/AIChatPanel.tsx`** — RAG 问答面板；**`MermaidBlock.tsx`** — Mermaid 图（strict 安全配置）。
- 图表组件：`components/charts/`（难度饼图、章节热力图、趋势线、雷达图等）。

## 6. 工具函数 `src/utils/`

- **`mathHtml.ts`** — `renderMathHtml()`：LaTeX 管道（公式提取、HTML 白名单、KaTeX 渲染），**所有数学渲染均须走此函数**。
- **`optionText.ts`** — `parseOptionLabel()`：解析 `A. / A、 / A． / A)` 题支前缀。
- **`answerCheck.ts`** — 答案比对；**`reviewInference.ts`** — 复习推理；**`uuid.ts`** — `safeId()`（ID 生成统一入口，禁直接 `crypto.randomUUID()`）。
- `cn.ts`、`format.ts`、`timeUtils.ts`、`masteryColor.ts`、`array.ts`、`passage.ts`、`radarData.ts`、`markdown.ts`、`dbErrorToast.ts`。

## 7. 关键字约定

- 路径别名 `@/` → `src/`。
- 样式：Tailwind + `--color-*` CSS 变量（明暗双主题），用 `cn()` 组合类。
- SM-2 简答题：间隔计算须等 AI 评分完成后进行。

## 8. 测试

- Vitest + jsdom + fake-indexeddb；单测与组件测试 co-located 在 `__tests__/`。
- E2E：Playwright（`e2e/`），后端全部由 `page.route` mock，真实 IndexedDB 写种。