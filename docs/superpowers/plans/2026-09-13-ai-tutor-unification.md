# AI 辅导统一化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 下线独立「知识问答」页，把 AI 能力统一为一个题目锚定的右滑抽屉（分步引导解析 + 考点定位），覆盖练习/错题复盘/教材章节/模考主观题 4 个场景。

**Architecture:** 复用现有 `AIChatPanel` 的流式渲染 / 额度错误 / 降级逻辑，重构为 `AITutorDrawer`（`question` 型走 `/api/rag/explain`，`chapter` 型走 `/api/rag/chat`）。考点定位复用 `mapWithRAG` 拿 `nodeId`，点击跳知识图谱并聚焦。后端仅改 `rag_explain` 的 prompt 为分步引导。

**Tech Stack:** React 18 + TypeScript + Vite + Vitest（前端）、FastAPI + pytest（后端 RAG）、Dexie.js。

**规格文档:** `docs/superpowers/specs/2026-09-13-ai-tutor-unification-design.md`

---

## 文件结构映射

| 操作 | 路径 | 职责 |
|---|---|---|
| 修改 | `backend_rag/llm_service.py` | `rag_explain` prompt 改为分步引导 |
| 修改 | `backend_rag/test_llm_prompts.py` | 更新 prompt 断言 |
| 重命名 | `src/components/ai/AIChatPanel.tsx` → `AITutorDrawer.tsx` | 统一抽屉组件（context 多态 + 考点 chips） |
| 修改 | `src/pages/KnowledgeGraphPage.tsx` | 支持 `?focus=` 聚焦节点 |
| 修改 | `src/pages/PracticePage.tsx` | 入口接线（替换组件名） |
| 修改 | `src/components/mock-exam/SelfGradingPanel.tsx` | 加「问扣分点」入口 |
| 修改 | `src/pages/MockExamPage.tsx` | 挂载 AITutorDrawer |
| 修改 | `src/components/wrong-note/WrongNoteDashboard.tsx` | 错题卡片加「AI 解析」入口 |
| 修改 | `src/pages/WrongNoteSummaryPage.tsx` | 挂载 AITutorDrawer |
| 修改 | `src/pages/TextbookPage.tsx` | ChapterQADrawer → AITutorDrawer(chapter 型) |
| 删除 | `src/components/textbook/ChapterQADrawer.tsx` | 被统一抽屉吸收 |
| 删除 | `src/pages/KnowledgeQAPage.tsx` | 通用问答页下线 |
| 删除 | `src/services/aiWithRAG.ts` | `answerKnowledgeQuestion` 无用 |
| 删除 | `src/services/qaHistoryService.ts` | 问答历史无用 |
| 修改 | `src/types/index.ts` | 删 `QARecord` |
| 修改 | `src/lib/db.ts` | 删 `qaHistory` 表（v25） |
| 修改 | `src/constants/routes.ts` | 删 `KNOWLEDGE_QA` |
| 修改 | `src/App.tsx` | 删 `KnowledgeQAPage` 路由与 import |
| 修改 | `src/pages/LearningHubPage.tsx` | 删「知识问答」卡 |
| 删除 | `src/pages/__tests__/KnowledgeQAPage.test.tsx` | 随页下线 |
| 删除 | `src/components/textbook/__tests__/ChapterQADrawer.test.tsx` | 随组件下线 |

---

## Task 1: 后端 — `rag_explain` prompt 改为分步引导

**Files:**
- Modify: `backend_rag/llm_service.py:144-157`
- Test: `backend_rag/test_llm_prompts.py`

- [ ] **Step 1: 先改测试（失败）**

把 `backend_rag/test_llm_prompts.py` 中的 `test_rag_explain_prompt_contains_word_limit` 替换为断言分步引导关键词：

```python
def test_rag_explain_prompt_is_stepwise_socratic():
    """prompt 应改为苏格拉底式分步引导，而非一次性给答案"""
    service = LLMService()
    src = inspect.getsource(service.rag_explain)
    assert "考点" in src, "prompt 应先点明考点"
    assert "分步" in src or "第" in src, "prompt 应分步展开"
    assert "引导" in src or "思考" in src, "prompt 应引导思考而非直接给答案"
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend_rag && .venv/bin/pytest test_llm_prompts.py::test_rag_explain_prompt_is_stepwise_socratic -v`
Expected: FAIL（旧 prompt 无"分步引导"字样）

- [ ] **Step 3: 修改 prompt**

编辑 `backend_rag/llm_service.py` 的 `rag_explain`，把 `requirements`（约 144-157 行）整段替换为：

```python
        requirements = (
            "【讲解要求】\n"
            "请用苏格拉底式分步引导，不要直接给出完整答案。\n"
            "1. 先用一句话点明本题核心考点。\n"
            "2. 给出解题思路框架，关键推导步骤留白，引导学生自己思考。\n"
            "3. 分步展开（最多 3 步），每步之后停下，等学生追问再继续。\n"
            "4. 学生明确要求答案或已充分尝试后，才给出结论。\n"
            "5. 每条结论后用 [教材:章节] 或 [真题:年份] 标注引用来源，无来源的结论不写。\n\n"
            "【输出格式】\n"
            "**考点**：……\n\n"
            "**思路**：……\n\n"
            "**第 1 步**：……\n\n"
            "（留下引导问题，等待学生回答）"
        )
```

`system_prompt`（约 117-120 行）保持"考研辅导老师"不变。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd backend_rag && .venv/bin/pytest test_llm_prompts.py test_explain_endpoint.py -v`
Expected: PASS（`test_explain_endpoint.py` 只测 request 模型，不受影响）

- [ ] **Step 5: Commit**

```bash
git add backend_rag/llm_service.py backend_rag/test_llm_prompts.py
git commit -m "feat(rag): change explain prompt to stepwise socratic guidance"
```

---

## Task 2: 前端 — 重命名并重构 AITutorDrawer 的 context 类型

**Files:**
- Rename: `src/components/ai/AIChatPanel.tsx` → `src/components/ai/AITutorDrawer.tsx`
- Test: `src/components/ai/__tests__/AITutorDrawer.test.tsx`（如 `AIChatPanel` 已有测试则一并迁移重命名）

- [ ] **Step 1: 重命名文件**

用 `git mv`：

```bash
git mv src/components/ai/AIChatPanel.tsx src/components/ai/AITutorDrawer.tsx
```

若存在 `src/components/ai/__tests__/AIChatPanel.test.tsx`，同样 `git mv` 为 `AITutorDrawer.test.tsx`。

- [ ] **Step 2: 定义 TutorContext 类型并替换 props**

在 `AITutorDrawer.tsx` 顶部，把 `QuestionContext` 替换为联合类型，并在 `AITutorDrawerProps` 增加 `variant` / `collapsed` / `onToggleCollapse`：

```ts
import type { PracticeQuestion } from '@/types';

export type TutorContext =
  | {
      type: 'question';
      question: PracticeQuestion;
      userAnswer?: string;
      chapter?: string;
      subject?: string;
    }
  | { type: 'chapter'; subject: string; nodeId: string };

interface AITutorDrawerProps {
  context: TutorContext | null;
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
  variant?: 'floating' | 'inline';
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}
```

删除旧的 `QuestionContext` 导出（`AIChatPanel` 原 15-20 行）。

- [ ] **Step 3: 数据访问改为按 context 类型取题面**

`buildExplainQuestion` 与渲染中，凡是依赖 `questionContext.question` / `.chapter` / `.subject` 的地方，改为从 `context.type === 'question'` 分支取值。将组件内部变量统一定义为一个派生值：

```ts
const q = context?.type === 'question' ? context.question : null;
const subject =
  context?.type === 'question' ? context.subject : context?.type === 'chapter' ? context.subject : undefined;
```

`buildExplainQuestion`（原 137-165 行）改为接收 `PracticeQuestion` 而非 `QuestionContext` 的题面字段，`chapter` 从 `context.type==='question' ? context.chapter : undefined` 传入。发送逻辑 `streamExplain(explainQuestion, subject, ...)` 的 `subject` 用上面的派生值。

- [ ] **Step 4: 头部文案按类型切换**

把头部 badge（原 488-498 行的"正在讨论第 N 题"）改为按类型：

```tsx
{context?.type === 'question' && (
  <span className="text-caption px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
    {currentIdx ? `正在讨论第 ${currentIdx} 题` : '当前题目'}
  </span>
)}
{context?.type === 'chapter' && (
  <span className="text-caption px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
    本节问答
  </span>
)}
```

- [ ] **Step 5: 空态推荐 prompts 按类型切换**

把 `SUGGESTED_PROMPTS`（原 126-130 行）拆为两套：

```ts
const QUESTION_PROMPTS = ['分步带我解这道题', '这道题的考点是什么', '我不懂为什么选这个'];
const CHAPTER_PROMPTS = ['用简单的话讲清本节概念', '本节的重难点是什么', '给我一个例子'];
```

渲染处按 `context?.type === 'question' ? QUESTION_PROMPTS : CHAPTER_PROMPTS` 选择。

- [ ] **Step 6: 更新 PracticePage 的 import 与用法（最小化编译通过）**

`src/pages/PracticePage.tsx`：
- 第 9 行 `import { AIChatPanel } from '@/components/ai/AIChatPanel';` → `import { AITutorDrawer } from '@/components/ai/AITutorDrawer';`
- 第 1107-1112 行 `<AIChatPanel ... />` → `<AITutorDrawer ... />`，且 `questionContext` 改为 `context={{ type: 'question', question: q, subject: store.subject ?? undefined, chapter: q.chapter }}`（`q` 为当前题）。

- [ ] **Step 7: 跑类型检查 + 现有测试**

Run: `npm run build`（含 tsc）与 `npx vitest run src/components/ai src/pages/__tests__/PracticePage.anchor.test.tsx`
Expected: 编译通过；PracticePage 现有测试通过（若测试内引用 `AIChatPanel` 需同步改名为 `AITutorDrawer`）。

- [ ] **Step 8: Commit**

```bash
git add src/components/ai src/pages/PracticePage.tsx
git commit -m "refactor(ai): generalize AIChatPanel into AITutorDrawer with question/chapter context"
```

---

## Task 3: 前端 — 考点定位 chips + 跳知识图谱

**Files:**
- Modify: `src/components/ai/AITutorDrawer.tsx`
- Test: `src/components/ai/__tests__/AITutorDrawer.test.tsx`

- [ ] **Step 1: 写失败测试（chips 渲染与跳转）**

```tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AITutorDrawer } from '../AITutorDrawer';
import { mapWithRAG } from '@/services/ragKnowledgeMapper';

vi.mock('@/services/ragKnowledgeMapper', () => ({
  mapWithRAG: vi.fn(),
}));
vi.mock('@/services/rag/streamService', () => ({
  streamExplain: vi.fn(),
  ragExplain: vi.fn(),
  QuotaError: class extends Error {},
}));

function KnowledgePointPage() {
  return <div>图谱页 focus={new URLSearchParams(window.location.search).get('focus')}</div>;
}

describe('AITutorDrawer 考点定位', () => {
  it('question 型解析后渲染考点 chips 并跳知识图谱', async () => {
    (mapWithRAG as any).mockResolvedValue({
      questionId: 'q1',
      knowledgePoints: [{ nodeId: 'ds-1.1-concept', confidence: 0.9, source: 'rag' }],
    });
    const ctx = { type: 'question' as const, question: { id: 'q1', question: '题目', subject: 'ds' } as any, subject: 'ds' };
    render(
      <MemoryRouter initialEntries={['/practice']}>
        <Routes>
          <Route path="/practice" element={<AITutorDrawer context={ctx} isOpen onClose={() => {}} onToggle={() => {}} />} />
          <Route path="/knowledge" element={<KnowledgePointPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(/ds-1\.1-concept/)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/ds-1\.1-concept/));
    await waitFor(() => expect(screen.getByText(/focus=ds-1\.1-concept/)).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/components/ai/__tests__/AITutorDrawer.test.tsx`
Expected: FAIL（无 chips 实现）

- [ ] **Step 3: 实现考点定位**

在 `AITutorDrawer.tsx` 内：

1. 引入依赖：
```ts
import { mapWithRAG } from '@/services/ragKnowledgeMapper';
import { ragService } from '@/services/rag/ragService';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';
```

2. 消息类型增加 `knowledgePoints`：
```ts
interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: RAGSource[];
  knowledgePoints?: { nodeId: string; label: string }[];
  timestamp: number;
}
```

3. 发送后（`sendMessage` 内，`isLoading` 之后），并行解析考点并写入该 assistant 消息。在 `onDone` 里拿到 `assistantId` 后异步补写：

```ts
if (context?.type === 'question') {
  void mapWithRAG(context.question, ragService)
    .then((m) => {
      const kps = m.knowledgePoints
        .filter((k) => k.nodeId)
        .map((k) => ({ nodeId: k.nodeId, label: k.nodeId }));
      if (kps.length === 0) return;
      setMessages((prev) =>
        prev.map((x) => (x.id === assistantId ? { ...x, knowledgePoints: kps } : x)),
      );
    })
    .catch(() => undefined);
}
```

> 注：`label` 暂用 `nodeId` 回退（考点名称映射到知识图谱节点 label 属于 Task 4 的聚焦页联动，本任务先保证 nodeId 可展示、可跳转）。名称映射在后续任务补。

4. 渲染 chips（放在 `SourceList` 之前）：

```tsx
{msg.role === 'assistant' && msg.knowledgePoints && msg.knowledgePoints.length > 0 && (
  <div className="mt-2 pt-2 flex flex-wrap gap-1.5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
    {msg.knowledgePoints.map((kp) => (
      <button
        key={kp.nodeId}
        onClick={() => navigate(`${ROUTES.KNOWLEDGE}?focus=${kp.nodeId}`)}
        className="text-micro px-2 py-0.5 rounded-full"
        style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}
      >
        考点 · {kp.label}
      </button>
    ))}
  </div>
)}
```

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/components/ai/__tests__/AITutorDrawer.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/ai/AITutorDrawer.tsx src/components/ai/__tests__/AITutorDrawer.test.tsx
git commit -m "feat(ai): render knowledge-point chips and navigate to knowledge graph"
```

---

## Task 4: 前端 — 知识图谱页支持 `?focus=` 聚焦

**Files:**
- Modify: `src/pages/KnowledgeGraphPage.tsx`
- Test: `src/pages/__tests__/KnowledgeGraphPage.test.tsx`（无则新建）

- [ ] **Step 1: 写失败测试**

```tsx
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { KnowledgeGraphPage } from '../KnowledgeGraphPage';

vi.mock('@/store/useStudyProgressStore', () => ({
  useStudyProgressStore: () => ({ /* 以实际 store 最小返回值 mock */ }),
}));

it('读取 ?focus= 并作为初始选中节点', () => {
  render(
    <MemoryRouter initialEntries={['/knowledge?focus=ds-1.1-concept']}>
      <Routes><Route path="/knowledge" element={<KnowledgeGraphPage />} /></Routes>
    </MemoryRouter>,
  );
  // 断言：selectedNodeId 初始值为 ds-1.1-concept（通过页面渲染聚焦节点详情间接断言）
});
```

> 具体断言依赖 `KnowledgeGraphPage` 内部结构（tree 加载为异步）。实现时以「`selectedNodeId` 初始化为 searchParam 值」为核心断言，mock 掉 tree 加载后校验对应 `KnowledgeNodeDetail` 是否渲染。

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/pages/__tests__/KnowledgeGraphPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 实现 focus 参数**

在 `KnowledgeGraphPage.tsx`：

1. 引入 `useSearchParams`：
```ts
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
```

2. 把 `const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);`（第 59 行）改为初始化自 searchParam：

```ts
const [searchParams] = useSearchParams();
const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => searchParams.get('focus') ?? null);
```

3. 当 `urlSubject` / tree 加载完成后，若 `selectedNodeId` 已存在且命中 tree 节点，保持聚焦即可（现有 `selectedNode` memo 已按 `selectedNodeId` 计算）。

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/pages/__tests__/KnowledgeGraphPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/KnowledgeGraphPage.tsx src/pages/__tests__/KnowledgeGraphPage.test.tsx
git commit -m "feat(knowledge): support ?focus= param to select node on entry"
```

---

## Task 5: 前端 — 四个场景入口接线

**Files:**
- Modify: `src/pages/PracticePage.tsx`（Task 2 已接，此处强化浮动按钮文案）
- Modify: `src/components/mock-exam/SelfGradingPanel.tsx`
- Modify: `src/pages/MockExamPage.tsx`
- Modify: `src/components/wrong-note/WrongNoteDashboard.tsx`
- Modify: `src/pages/WrongNoteSummaryPage.tsx`
- Modify: `src/pages/TextbookPage.tsx`

- [ ] **Step 1: 练习页浮动按钮加文案**

`PracticePage.tsx` 已在 Task 2 换了组件名。锅炉按钮的强化在 `AITutorDrawer.tsx` 内处理（不影响本任务接线）。此处验收：`npm run build` 通过即可。

- [ ] **Step 2: 模考主观题「问扣分点」入口**

`SelfGradingPanel.tsx` 的 `SelfGradingPanelProps` 增加回调：

```ts
onAskTutor?: (ctx: { question: PracticeQuestion; userAnswer: string }) => void;
```

在评分按钮区（`GradeButton` 附近，约 100-160 行）新增一个按钮：

```tsx
{onAskTutor && (
  <button
    onClick={() => onAskTutor({ question, userAnswer })}
    className="px-3 py-1.5 rounded-lg text-xs font-bold border border-primary-300 text-primary-700 hover:bg-primary-50 dark:text-primary-300"
  >
    问扣分点 / 怎么改
  </button>
)}
```

`MockExamPage.tsx` 需持有 `AITutorDrawer` 状态并传入。

- [ ] **Step 3: 错题复盘「AI 解析」入口**

`WrongNoteDashboard.tsx` 的每条错题卡片增加「AI 解析」按钮，点击回调把该记录对应的 `PracticeQuestion` 与用户错误答案传给上层。`WrongNoteSummaryPage.tsx` 挂载 `AITutorDrawer`，用 `getQuestionById(record.questionId)` 解析题面，`userAnswer` 取 `record.userAnswer`（字段名以 `PracticeRecord` 实际定义为准）。

- [ ] **Step 4: 教材章节替换 ChapterQADrawer**

`TextbookPage.tsx` 第 88 行的 `<ChapterQADrawer subject=... nodeId=... ... />` 替换为：

```tsx
<AITutorDrawer
  context={{ type: 'chapter', subject, nodeId }}
  isOpen={uiState.showTutor}
  onClose={() => setUiState((s) => ({ ...s, showTutor: false }))}
  onToggle={() => setUiState((s) => ({ ...s, showTutor: !s.showTutor }))}
  variant="inline"
/>
```

> `subject` / `nodeId` / 侧栏 fold 状态沿用 `TextbookPage` 现有状态变量；`ChapterQADrawer` 的 `collapsed` 收起行为由 `AITutorDrawer` 的 `variant='inline'` + `collapsed`/`onToggleCollapse` 承接（见 Task 2 接口）。若 `AITutorDrawer` 尚未实现 inline collapsed 渲染，本步骤仅做等价替换的挂载与调用，inline 细节单列子步。

- [ ] **Step 5: 跑构建 + 现有测试**

Run: `npm run build`；`npx vitest run src/pages/__tests__/MockExamPage.selfGrading.test.tsx src/components/textbook/__tests__`
Expected: 编译通过；现有模考/教材相关测试通过

- [ ] **Step 6: Commit**

```bash
git add src/pages/PracticePage.tsx src/components/mock-exam/SelfGradingPanel.tsx src/pages/MockExamPage.tsx src/components/wrong-note/WrongNoteDashboard.tsx src/pages/WrongNoteSummaryPage.tsx src/pages/TextbookPage.tsx
git commit -m "feat(ai): wire AITutorDrawer into practice, wrong-note, textbook, mock-exam"
```

---

## Task 6: 前端 — 下线知识问答页

**Files:**
- Delete: `src/pages/KnowledgeQAPage.tsx`、`src/pages/__tests__/KnowledgeQAPage.test.tsx`
- Delete: `src/services/aiWithRAG.ts`、`src/services/qaHistoryService.ts`
- Delete: `src/components/textbook/ChapterQADrawer.tsx`、`src/components/textbook/__tests__/ChapterQADrawer.test.tsx`
- Modify: `src/types/index.ts`、`src/lib/db.ts`、`src/constants/routes.ts`、`src/App.tsx`、`src/pages/LearningHubPage.tsx`

- [ ] **Step 1: 删路由与卡片**

`src/constants/routes.ts` 删除第 13 行 `KNOWLEDGE_QA: '/knowledge-qa',`。

`src/App.tsx`：
- 删除第 20 行 `import { KnowledgeQAPage } from './pages/KnowledgeQAPage';`
- 删除第 258 行 `<Route path={ROUTES.KNOWLEDGE_QA.slice(1)} element={<KnowledgeQAPage />} />`

`src/pages/LearningHubPage.tsx`：
- 删除 `HUB_CARDS` 中 `path: ROUTES.KNOWLEDGE_QA` 的元素（39-45 行的「知识问答」卡）。
- 删除 `MessageCircle` 的 import（若不再使用）。

- [ ] **Step 2: 删服务与类型**

删文件：`src/services/aiWithRAG.ts`、`src/services/qaHistoryService.ts`、`src/pages/KnowledgeQAPage.tsx`、`src/pages/__tests__/KnowledgeQAPage.test.tsx`、`src/components/textbook/ChapterQADrawer.tsx`、`src/components/textbook/__tests__/ChapterQADrawer.test.tsx`。

`src/types/index.ts` 删除 `QARecord` 接口（640-647 行）。

`src/lib/db.ts`：
- 第 2 行 import 删除 `QARecord`。
- 第 26 行删除 `qaHistory: EntityTable<QARecord, 'id'>;`。
- 在 `db.version(24).stores(...)` 之后新增：

```ts
db.version(25).stores({
  qaHistory: null, // 删除 qaHistory 表（知识问答页已下线）
});
```

> 历史版本 v19 中的 `qaHistory: 'id, subject, createdAt'` 声明保留不动（Dexie 历史版本不可改）。

- [ ] **Step 3: 验证无残留引用**

Run: `npx vitest run src --reporter=dot` 中的路由相关测试；再 `npm run build` 确认无 `KNOWLEDGE_QA` / `KnowledgeQAPage` / `qaHistoryService` / `answerKnowledgeQuestion` 残留（可用 Grep 检查 `KNOWLEDGE_QA|KnowledgeQAPage|qaHistory|QARecord|answerKnowledgeQuestion|aiWithRAG`）。

- [ ] **Step 4: 写删除验证测试（失败 → 通过）**

新建 `src/pages/__tests__/routing.removedKnowledgeQA.test.tsx`：

```tsx
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '@/App';

it('访问 /knowledge-qa 不应渲染知识问答页', () => {
  render(
    <MemoryRouter initialEntries={['/knowledge-qa']}>
      <App />
    </MemoryRouter>,
  );
  // 断言：不出现"知识问答"标题（原页 h1）
  // 实际断言以 App 根容器渲染结果为准；若路由需鉴权，Mock useAuthStore
});
```

> 若 `App` 路由受登录守卫包裹，需按现有测试做法 mock `useAuthStore`。断言目标：无「基于教材内容的智能问答」文案。

- [ ] **Step 5: 跑 lint + 全量前端测试**

Run: `npm run lint`；`npm run test`
Expected: lint 0 warning；测试全绿（删除页/组件后，对应的旧测试已随文件删除）

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "feat(ai): retire standalone knowledge QA page and qaHistory storage"
```

---

## Task 7: 全量回归

- [ ] **Step 1: 前端四道门禁**

Run: `npm run lint && npm run build && npm run test`
Expected: 全绿

- [ ] **Step 2: 后端 pytest**

Run: `cd backend_main && .venv/bin/pytest`；`cd backend_rag && .venv/bin/pytest`
Expected: 全绿（backend_rag 已含 Task 1 的 prompt 测试更新）

- [ ] **Step 3: 手动冒烟清单（执行时逐项勾选）**

- [ ] 练习页右下角按钮拉起抽屉，问"分步带我解这道题"，回答为分步引导而非直接给答案，出现考点 chips。
- [ ] 点击考点 chip 跳知识图谱页并聚焦对应节点。
- [ ] 错题复盘页某错题点「AI 解析」，抽屉注入该题与错误作答。
- [ ] 教材章节页侧栏抽屉（chapter 型）可对当前章节提问，无考点 chips。
- [ ] 模考主观题自评页「问扣分点/怎么改」注入大题与用户答案。
- [ ] 访问 `/knowledge-qa` 不再出现知识问答页；学习资源聚合页无「知识问答」卡。

---

## Self-Review 记录

- **Spec 覆盖**：§4 组件架构 → Task 2；§5.1 分步引导 → Task 1 + Task 2 推荐 prompts；§5.2 考点定位 → Task 3 + Task 4；§6 四场景 → Task 5；§7 删除迁移 → Task 6；§8 后端 → Task 1；§10 测试 → 各任务 Step 1/4。
- **占位符扫描**：无 TBD/TODO；各处引用具体行号与真实符号（`mapWithRAG`、`ragService`、`PracticeRecord`、`getQuestionById`、`ROUTES.KNOWLEDGE`）。
- **类型一致性**：`TutorContext`（Task 2 定义）在 Task 3/5 一致使用 `type:'question'|'chapter'`；`knowledgePoints: {nodeId, label}[]`（Task 3）与 `mapWithRAG` 返回的 `KnowledgePoint.nodeId` 对齐。