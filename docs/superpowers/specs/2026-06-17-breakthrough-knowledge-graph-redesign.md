# 专项突破 + 知识图谱功能改造设计

## 问题诊断

专项突破和知识图谱两个页面存在"展示有余、行动不足"的问题：

- **专项突破**：10个区块的只读看板，章节筛选器是死代码，弱知识点无法直接练习
- **知识图谱**：纯可视化面板，点击节点只弹信息，不能发起练习
- **共同问题**：数据层完善（Ebbinghaus遗忘曲线、错误基因诊断、弱项计划五阶段），但UI没有闭环 — 用户看到弱项后没有下一步

## 设计目标

将两个页面从"发现问题"的看板，改造为"发现问题→解决问题"的训练指挥中心。

**约束**：
- 复用已有代码，最小化新增
- 保持简洁美观，不堆砌功能
- 用户能清晰看到每个功能的位置和作用

---

## 一、专项突破页改造

### 1.1 修复章节筛选器

`chapterId` state 已存在但未使用。在以下数据查询处加 `chapterId` 过滤：
- 错题数统计
- 正确率计算
- 章节薄弱度分析
- 弱知识点列表
- 每日练习统计

切换章节时 `useEffect` 重新触发所有查询。

### 1.2 弱知识点卡片增加练习入口

现状：每个卡片显示 phase、mastery%、错题数，纯展示。

改造：
- 卡片右侧加"练习"按钮（文字按钮，非图标，保持清晰）
- 点击调用 `usePracticeStore.startKnowledgePointPractice(subject, plan.recordIds)`
- 按钮在 phase=mastered 时隐藏
- 按钮在 recordIds 为空时 disabled + tooltip "暂无相关题目"

### 1.3 章节薄弱度条可点击

现状：6个横向进度条，纯展示。

改造：
- 进度条区域加 `cursor-pointer` + hover 高亮
- 点击调用 `usePracticeStore.startChapterPractice(subject, chapter)`
- 该章节无题目时不显示点击态

### 1.4 练习完成反馈

练习结束回到 BreakthroughPage 时：
- 读取 `lastSessionSnapshot`
- 如果 snapshot.mode 为 `'weak-spot'` 或 `'chapter'`，显示顶部提示条
- 内容：`"本次练习 X 题，正确率 Y%"` — 简洁一行
- 3秒后自动消失（CSS animation fade-out）
- 数据自动刷新（mastery 从 practiceRecords 实时计算）

### 1.5 精简冗余

- "模拟考试"和"成绩趋势"合并为一行小链接，不占独立区块
- 把视觉焦点让给弱知识点和章节薄弱度

---

## 二、知识图谱页改造

### 2.1 弱节点推荐栏加练习按钮

现状：5个 chip，点击高亮节点。

改造：
- 每个 chip 右侧加"▶"图标按钮（16px，不抢视觉焦点）
- 点击直接启动该节点的推荐题目练习
- 使用 `nodeMastery.recommendedQuestionIds`（已有，最多5题）
- 无推荐题目时按钮不显示

### 2.2 节点详情侧栏加练习按钮

现状：侧栏显示掌握度、错题数、前置知识、关联题目。

改造：
- 掌握度区域下方加主按钮"针对此知识点练习"（蓝色，与侧栏风格一致）
- 有 `recommendedQuestionIds` 时直接用
- 无推荐题目时用 `knowledgeMappingService` 获取该节点映射的题目
- 仍无题目时按钮 disabled
- 点击后跳转练习页，侧栏保持（不强制收起）

### 2.3 热力图薄弱 tile 练习入口

现状：点击 tile 打开侧栏。

改造：
- 掌握度 < 40% 的 tile 右下角显示一个小"▶"图标
- 点击图标直接开始练习（不打开侧栏）
- 点击 tile 其他区域仍打开侧栏（行为不变）
- 掌握度 >= 40% 的 tile 不显示图标，保持视觉干净

### 2.4 练习完成自动刷新

- 从图谱跳转练习时，URL 参数标记 `from=knowledge-graph`
- 练习结束页根据来源显示"返回知识图谱"按钮
- 回到图谱后自动调用 `getAllNodeMastery()` 刷新数据
- 树状图节点颜色和热力图 tile 颜色自动更新

---

## 三、数据流与服务层改动

### 3.1 practiceStore 新增方法

```typescript
startKnowledgePointPractice(subject: string, questionIds: string[]): Promise<void>
```

- 接收一组具体题目 ID
- 通过 `getQuestionById` 逐个解析为 PracticeQuestion
- 复用现有 session 初始化逻辑（startSession、bookmarks、marked）
- 使用已有 `'weak-spot'` mode，无需新增模式

### 3.2 数据刷新机制

- 知识图谱：`getAllNodeMastery()` 已是实时计算，从练习页返回后重新调用即可
- 专项突破：`getPlansBySubject()` 已是实时查询，同理
- 不需要新增缓存或持久化机制

### 3.3 章节筛选器过滤逻辑

在 BreakthroughPage 的数据查询中加入 chapterId 过滤：
- 正确率统计：`practiceRecords.filter(r => !chapterId || r.chapter === chapterId)`
- 弱知识点：`plans.filter(p => !chapterId || p.knowledgePoint.includes(chapter))`
- 章节薄弱度：章节筛选时只显示选中章节（或全部）

---

## 四、边界情况

| 场景 | 处理 |
|------|------|
| 无弱项 | 专项突破显示空状态"暂无弱项，继续保持！"；图谱弱节点栏不显示 |
| 知识点仅1-2题 | 练习按钮可用，按钮旁显示"N题"提示 |
| 章节无题目 | 章节薄弱度条不显示练习入口 |
| 用户中途退出 | 不影响数据，下次进入重新加载 |
| 无AI API key | 错误基因分析跳过，弱项计划不创建（已有逻辑） |

---

## 五、不改动的部分

- `knowledgeGraphService` — 已有方法全部复用
- `useWrongNoteStore` — 弱项计划系统完整
- IndexedDB schema — 不新增表或字段
- 树状图布局、颜色编码、图例
- 搜索和筛选功能
- 前置知识箭头和依赖关系

## 六、涉及文件

| 文件 | 改动类型 |
|------|----------|
| `src/pages/BreakthroughPage.tsx` | 主要改造 |
| `src/pages/KnowledgeGraphPage.tsx` | 增加交互 |
| `src/store/usePracticeStore.ts` | 新增1个方法 |
| `src/components/` | 可能提取1-2个复用组件（弱项卡片、练习按钮） |
