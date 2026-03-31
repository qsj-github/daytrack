# DayTrack 阶段 5-7 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 DayTrack 补齐自动化测试、深色模式+快捷键、Vercel 部署三个阶段，使其具备作品集级别的完整度。

**Architecture:** 先抽取纯函数到 `utils/` 使其可测，再用 Vitest + Testing Library 覆盖核心逻辑；深色模式通过 Tailwind `class` 策略 + 持久化 Zustand store 驱动；最终以静态 SPA 形式部署到 Vercel。

**Tech Stack:** Vitest、@testing-library/react、jsdom、fake-indexeddb、zustand/middleware (persist)、Tailwind darkMode: 'class'、Vercel CLI

---

## 文件结构总览

### 新建文件
- `vitest.config.ts` — Vitest 配置（jsdom 环境、全局 API、setup 文件）
- `src/test/setup.ts` — 引入 @testing-library/jest-dom 匹配器
- `src/utils/timeUtils.ts` — 纯函数：秒数格式化、分钟转时分
- `src/utils/statsUtils.ts` — 纯函数：ActivityRecord 数组 → 统计对象
- `src/utils/__tests__/timeUtils.test.ts`
- `src/utils/__tests__/statsUtils.test.ts`
- `src/store/__tests__/usePomodoroStore.test.ts`
- `src/store/__tests__/useActivityStore.test.ts`
- `src/store/useThemeStore.ts` — 深色模式状态（persist 持久化）
- `src/hooks/useKeyboardShortcuts.ts` — Space/N/Esc 快捷键 hook

### 修改文件
- `package.json` — 添加 test/coverage 脚本
- `tailwind.config.js` — 开启 `darkMode: 'class'`
- `src/components/PomodoroTimer.tsx` — 使用 `timeUtils.formatTime`
- `src/store/useActivityStore.ts` — 使用 `statsUtils.calculateStats`
- `src/App.tsx` — 引入 useThemeStore、useKeyboardShortcuts，添加 dark: 样式
- `src/components/PomodoroTimer.tsx` — 添加 dark: 样式
- `src/components/RecordPanel.tsx` — 添加 dark: 样式
- `src/components/ActivityItem.tsx` — 添加 dark: 样式
- `src/components/ActiveTask.tsx` — 添加 dark: 样式

---

## 阶段 5：自动化测试

### Task 1：安装测试依赖并配置 Vitest

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `src/test/setup.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom @vitest/coverage-v8 jsdom fake-indexeddb
```

预期：`node_modules` 中出现 `vitest`，无报错。

- [ ] **Step 2: 创建 `vitest.config.ts`**

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: ['src/test/**', 'src/main.tsx'],
    },
  },
})
```

- [ ] **Step 3: 创建 `src/test/setup.ts`**

```typescript
// src/test/setup.ts
import '@testing-library/jest-dom'
```

- [ ] **Step 4: 在 `package.json` 中添加脚本**

在 `"scripts"` 对象内追加：

```json
"test": "vitest run",
"test:watch": "vitest",
"test:coverage": "vitest run --coverage"
```

完整 scripts 块：

```json
"scripts": {
  "dev": "vite",
  "build": "tsc && vite build",
  "lint": "eslint . --ext ts,tsx --report-unused-disable-directives --max-warnings 0",
  "preview": "vite preview",
  "test": "vitest run",
  "test:watch": "vitest",
  "test:coverage": "vitest run --coverage"
}
```

- [ ] **Step 5: 验证 Vitest 环境可用**

创建一个占位测试 `src/test/smoke.test.ts`：

```typescript
// src/test/smoke.test.ts
describe('smoke', () => {
  it('vitest is working', () => {
    expect(1 + 1).toBe(2)
  })
})
```

运行：

```bash
npm test
```

预期输出：`✓ src/test/smoke.test.ts (1)`，PASS。

- [ ] **Step 6: 删除占位测试并提交**

```bash
del src\test\smoke.test.ts
git add vitest.config.ts src/test/setup.ts package.json package-lock.json
git commit -m "chore: add vitest + testing-library setup"
```

---

### Task 2：抽取时间工具函数并测试

**Files:**
- Create: `src/utils/timeUtils.ts`
- Create: `src/utils/__tests__/timeUtils.test.ts`
- Modify: `src/components/PomodoroTimer.tsx` — 删除内联 `formatTime`，改用导入

- [ ] **Step 1: 写失败的测试**

创建 `src/utils/__tests__/timeUtils.test.ts`：

```typescript
import { describe, it, expect } from 'vitest'
import { formatTime, formatTotalTime } from '../timeUtils'

describe('formatTime', () => {
  it('formats zero seconds as 00:00', () => {
    expect(formatTime(0)).toBe('00:00')
  })

  it('formats 90 seconds as 01:30', () => {
    expect(formatTime(90)).toBe('01:30')
  })

  it('formats 25 minutes (1500s) as 25:00', () => {
    expect(formatTime(1500)).toBe('25:00')
  })

  it('pads single-digit seconds with leading zero', () => {
    expect(formatTime(65)).toBe('01:05')
  })
})

describe('formatTotalTime', () => {
  it('returns 0 hours 0 mins for 0 total minutes', () => {
    expect(formatTotalTime(0)).toEqual({ hours: 0, mins: 0 })
  })

  it('returns 1 hour 30 mins for 90 total minutes', () => {
    expect(formatTotalTime(90)).toEqual({ hours: 1, mins: 30 })
  })

  it('returns correct breakdown for 145 minutes', () => {
    expect(formatTotalTime(145)).toEqual({ hours: 2, mins: 25 })
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npm test -- src/utils/__tests__/timeUtils.test.ts
```

预期：FAIL，提示 `Cannot find module '../timeUtils'`。

- [ ] **Step 3: 创建 `src/utils/timeUtils.ts`**

```typescript
// src/utils/timeUtils.ts

/**
 * 将秒数格式化为 MM:SS 字符串
 * @example formatTime(90) → "01:30"
 */
export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

/**
 * 将总分钟数拆分为小时和分钟
 * @example formatTotalTime(90) → { hours: 1, mins: 30 }
 */
export function formatTotalTime(totalMinutes: number): { hours: number; mins: number } {
  return {
    hours: Math.floor(totalMinutes / 60),
    mins: totalMinutes % 60,
  }
}
```

- [ ] **Step 4: 运行测试，确认全部通过**

```bash
npm test -- src/utils/__tests__/timeUtils.test.ts
```

预期：`✓ 7 tests passed`。

- [ ] **Step 5: 更新 `PomodoroTimer.tsx` 使用工具函数**

找到 `PomodoroTimer.tsx` 中的内联 `formatTime` 函数：

```typescript
// 删除这段（约第7-10行）：
const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}
```

在文件顶部 import 区域追加：

```typescript
import { formatTime } from '../utils/timeUtils'
```

- [ ] **Step 6: 提交**

```bash
git add src/utils/timeUtils.ts src/utils/__tests__/timeUtils.test.ts src/components/PomodoroTimer.tsx
git commit -m "feat(test): extract and test formatTime/formatTotalTime utils"
```

---

### Task 3：抽取统计计算函数并测试

**Files:**
- Create: `src/utils/statsUtils.ts`
- Create: `src/utils/__tests__/statsUtils.test.ts`
- Modify: `src/store/useActivityStore.ts` — 使用 `calculateStats`

- [ ] **Step 1: 写失败的测试**

创建 `src/utils/__tests__/statsUtils.test.ts`：

```typescript
import { describe, it, expect } from 'vitest'
import { calculateStats } from '../statsUtils'
import { ActivityRecord } from '../../types'

const makeRecord = (
  category: ActivityRecord['category'],
  startMinutesAgo: number,
  durationMinutes: number
): ActivityRecord => {
  const now = Date.now()
  return {
    id: Math.random(),
    category,
    startTime: new Date(now - startMinutesAgo * 60000),
    endTime: new Date(now - startMinutesAgo * 60000 + durationMinutes * 60000),
  }
}

describe('calculateStats', () => {
  it('returns zeros for empty records array', () => {
    const result = calculateStats([])
    expect(result.totalMinutes).toBe(0)
    expect(result.categoryBreakdown.study).toBe(0)
  })

  it('sums up total minutes correctly', () => {
    const records = [
      makeRecord('study', 60, 30),
      makeRecord('work', 30, 45),
    ]
    const result = calculateStats(records)
    expect(result.totalMinutes).toBe(75)
  })

  it('breaks down minutes by category', () => {
    const records = [
      makeRecord('study', 120, 20),
      makeRecord('study', 90, 10),
      makeRecord('exercise', 60, 40),
    ]
    const result = calculateStats(records)
    expect(result.categoryBreakdown.study).toBe(30)
    expect(result.categoryBreakdown.exercise).toBe(40)
    expect(result.categoryBreakdown.work).toBe(0)
  })

  it('ignores records without endTime', () => {
    const ongoing: ActivityRecord = {
      category: 'work',
      startTime: new Date(),
    }
    const result = calculateStats([ongoing])
    expect(result.totalMinutes).toBe(0)
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npm test -- src/utils/__tests__/statsUtils.test.ts
```

预期：FAIL，提示 `Cannot find module '../statsUtils'`。

- [ ] **Step 3: 创建 `src/utils/statsUtils.ts`**

```typescript
// src/utils/statsUtils.ts
import { ActivityRecord, CategoryType } from '../types'

export type CategoryBreakdown = Record<CategoryType, number>

const EMPTY_BREAKDOWN: CategoryBreakdown = {
  study: 0,
  work: 0,
  entertainment: 0,
  exercise: 0,
  rest: 0,
  other: 0,
}

/**
 * 根据活动记录数组计算总时长和各分类时长
 * 忽略没有 endTime 的进行中记录
 */
export function calculateStats(records: ActivityRecord[]): {
  totalMinutes: number
  categoryBreakdown: CategoryBreakdown
} {
  const categoryBreakdown: CategoryBreakdown = { ...EMPTY_BREAKDOWN }
  let totalMinutes = 0

  records.forEach((record) => {
    if (!record.endTime) return
    const duration = Math.floor(
      (new Date(record.endTime).getTime() - new Date(record.startTime).getTime()) / 60000
    )
    totalMinutes += duration
    categoryBreakdown[record.category] += duration
  })

  return { totalMinutes, categoryBreakdown }
}
```

- [ ] **Step 4: 运行测试，确认全部通过**

```bash
npm test -- src/utils/__tests__/statsUtils.test.ts
```

预期：`✓ 4 tests passed`。

- [ ] **Step 5: 更新 `useActivityStore.ts` 使用 `calculateStats`**

在文件顶部 import 区域追加：

```typescript
import { calculateStats } from '../utils/statsUtils'
```

在 `fetchActivities` action 中，找到手动计算统计的那段代码：

```typescript
// 删除这段（约25-40行）：
let totalMinutes = 0
const categoryBreakdown: Record<CategoryType, number> = {
  study: 0,
  work: 0,
  entertainment: 0,
  exercise: 0,
  rest: 0,
  other: 0,
}

records.forEach(record => {
  if (record.endTime) {
    const duration = Math.floor((new Date(record.endTime).getTime() - new Date(record.startTime).getTime()) / 60000);
    totalMinutes += duration;
    categoryBreakdown[record.category] += duration;
  }
});
```

替换为：

```typescript
const { totalMinutes, categoryBreakdown } = calculateStats(records)
```

- [ ] **Step 6: 运行全部测试确认无回归**

```bash
npm test
```

预期：所有测试通过。

- [ ] **Step 7: 提交**

```bash
git add src/utils/statsUtils.ts src/utils/__tests__/statsUtils.test.ts src/store/useActivityStore.ts
git commit -m "feat(test): extract and test calculateStats util, simplify store"
```

---

### Task 4：测试 PomodoroStore

**Files:**
- Create: `src/store/__tests__/usePomodoroStore.test.ts`

- [ ] **Step 1: 写测试**

创建 `src/store/__tests__/usePomodoroStore.test.ts`：

```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePomodoroStore } from '../usePomodoroStore'

// 每次测试前重置 store 到初始状态
beforeEach(() => {
  act(() => {
    usePomodoroStore.setState({
      status: 'idle',
      timeLeft: 25 * 60,
      sessionsCompleted: 0,
      settings: {
        focusTime: 25,
        shortBreakTime: 5,
        longBreakTime: 15,
        sessionsUntilLongBreak: 4,
      },
    })
  })
})

describe('usePomodoroStore', () => {
  it('初始状态为 idle，timeLeft 为 25 分钟', () => {
    const { result } = renderHook(() => usePomodoroStore())
    expect(result.current.status).toBe('idle')
    expect(result.current.timeLeft).toBe(1500)
  })

  it('startFocus 将状态切换为 focus', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => result.current.startFocus())
    expect(result.current.status).toBe('focus')
    expect(result.current.timeLeft).toBe(1500)
  })

  it('tick 每次减少 1 秒', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => {
      result.current.startFocus()
      result.current.tick()
      result.current.tick()
    })
    expect(result.current.timeLeft).toBe(1498)
  })

  it('timeLeft 为 0 时 tick 不继续减少', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => {
      usePomodoroStore.setState({ status: 'focus', timeLeft: 0 })
      result.current.tick()
    })
    expect(result.current.timeLeft).toBe(0)
  })

  it('专注结束时 sessionsCompleted 增加 1', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => {
      usePomodoroStore.setState({ status: 'focus', timeLeft: 0 })
      result.current.tick()
    })
    expect(result.current.sessionsCompleted).toBe(1)
  })

  it('setSettings 可修改 focusTime', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => result.current.setSettings({ focusTime: 50 }))
    expect(result.current.settings.focusTime).toBe(50)
  })

  it('resetTimer 恢复到 idle 并重置 timeLeft', () => {
    const { result } = renderHook(() => usePomodoroStore())
    act(() => {
      result.current.startFocus()
      result.current.tick()
      result.current.resetTimer()
    })
    expect(result.current.status).toBe('idle')
    expect(result.current.timeLeft).toBe(1500)
  })
})
```

- [ ] **Step 2: 运行测试**

```bash
npm test -- src/store/__tests__/usePomodoroStore.test.ts
```

预期：`✓ 7 tests passed`。

- [ ] **Step 3: 提交**

```bash
git add src/store/__tests__/usePomodoroStore.test.ts
git commit -m "feat(test): add usePomodoroStore unit tests"
```

---

### Task 5：测试 ActivityStore（mock Dexie）

**Files:**
- Create: `src/store/__tests__/useActivityStore.test.ts`

- [ ] **Step 1: 写测试**

创建 `src/store/__tests__/useActivityStore.test.ts`：

```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useActivityStore } from '../useActivityStore'

// Mock 掉 db 模块，避免真实 IndexedDB 调用
vi.mock('../../lib/db', () => ({
  db: {
    activities: {
      where: vi.fn().mockReturnValue({
        aboveOrEqual: vi.fn().mockReturnValue({
          reverse: vi.fn().mockReturnValue({
            toArray: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
      add: vi.fn().mockResolvedValue(1),
    },
  },
}))

beforeEach(() => {
  act(() => {
    useActivityStore.setState({
      activities: [],
      currentActivity: null,
      isLoading: false,
      stats: {
        totalMinutes: 0,
        categoryBreakdown: {
          study: 0, work: 0, entertainment: 0,
          exercise: 0, rest: 0, other: 0,
        },
      },
    })
  })
  localStorage.clear()
})

describe('useActivityStore', () => {
  it('初始状态：无当前活动', () => {
    const { result } = renderHook(() => useActivityStore())
    expect(result.current.currentActivity).toBeNull()
  })

  it('startActivity 设置 currentActivity', async () => {
    const { result } = renderHook(() => useActivityStore())
    await act(async () => {
      await result.current.startActivity('study', '看书')
    })
    expect(result.current.currentActivity?.category).toBe('study')
    expect(result.current.currentActivity?.description).toBe('看书')
  })

  it('stopActivity 清空 currentActivity', async () => {
    const { result } = renderHook(() => useActivityStore())
    await act(async () => {
      await result.current.startActivity('work', '写代码')
      await result.current.stopActivity()
    })
    expect(result.current.currentActivity).toBeNull()
  })

  it('stopActivity 后 activities 数组新增一条记录', async () => {
    const { result } = renderHook(() => useActivityStore())
    await act(async () => {
      await result.current.startActivity('exercise', '跑步')
      await result.current.stopActivity()
    })
    expect(result.current.activities).toHaveLength(1)
    expect(result.current.activities[0].category).toBe('exercise')
  })
})
```

- [ ] **Step 2: 运行测试**

```bash
npm test -- src/store/__tests__/useActivityStore.test.ts
```

预期：`✓ 4 tests passed`。

- [ ] **Step 3: 运行全部测试 + 查看覆盖率**

```bash
npm run test:coverage
```

预期：所有测试通过，覆盖率报告生成到 `coverage/` 目录。

- [ ] **Step 4: 提交**

```bash
git add src/store/__tests__/useActivityStore.test.ts
git commit -m "feat(test): add useActivityStore unit tests with db mock"
```

---

## 阶段 6：体验优化

### Task 6：开启 Tailwind 深色模式

**Files:**
- Modify: `tailwind.config.js`

- [ ] **Step 1: 修改 `tailwind.config.js`**

打开 `tailwind.config.js`，找到 `module.exports = {` 对象，在其中添加 `darkMode` 字段：

```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',   // ← 添加这一行
  theme: {
    extend: {
      colors: {
        primary: {
          50:  '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
        }
      }
    },
  },
  plugins: [],
}
```

（注意：保留你现有的 theme.extend.colors 内容，只添加 `darkMode: 'class'` 这一行。）

- [ ] **Step 2: 提交**

```bash
git add tailwind.config.js
git commit -m "chore: enable Tailwind darkMode class strategy"
```

---

### Task 7：创建主题 Store

**Files:**
- Create: `src/store/useThemeStore.ts`

- [ ] **Step 1: 写失败的测试**

创建 `src/store/__tests__/useThemeStore.test.ts`：

```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useThemeStore } from '../useThemeStore'

beforeEach(() => {
  act(() => {
    useThemeStore.setState({ isDark: false })
  })
  document.documentElement.classList.remove('dark')
})

describe('useThemeStore', () => {
  it('初始状态为亮色模式', () => {
    const { result } = renderHook(() => useThemeStore())
    expect(result.current.isDark).toBe(false)
  })

  it('toggle 切换为深色，同时给 html 元素加上 dark class', () => {
    const { result } = renderHook(() => useThemeStore())
    act(() => result.current.toggle())
    expect(result.current.isDark).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('再次 toggle 切换回亮色，移除 dark class', () => {
    const { result } = renderHook(() => useThemeStore())
    act(() => result.current.toggle())
    act(() => result.current.toggle())
    expect(result.current.isDark).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npm test -- src/store/__tests__/useThemeStore.test.ts
```

预期：FAIL，提示 `Cannot find module '../useThemeStore'`。

- [ ] **Step 3: 创建 `src/store/useThemeStore.ts`**

```typescript
// src/store/useThemeStore.ts
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface ThemeState {
  isDark: boolean
  toggle: () => void
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      isDark: false,
      toggle: () =>
        set((state) => {
          const next = !state.isDark
          document.documentElement.classList.toggle('dark', next)
          return { isDark: next }
        }),
    }),
    {
      name: 'daytrack-theme',
      // 恢复持久化状态时也要同步 DOM
      onRehydrateStorage: () => (state) => {
        if (state?.isDark) {
          document.documentElement.classList.add('dark')
        }
      },
    }
  )
)
```

- [ ] **Step 4: 运行测试，确认通过**

```bash
npm test -- src/store/__tests__/useThemeStore.test.ts
```

预期：`✓ 3 tests passed`。

- [ ] **Step 5: 提交**

```bash
git add src/store/useThemeStore.ts src/store/__tests__/useThemeStore.test.ts
git commit -m "feat: add useThemeStore with persist middleware"
```

---

### Task 8：为 App.tsx 添加深色模式样式和主题切换按钮

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: 在 App.tsx 顶部引入 useThemeStore**

在现有 import 区域追加：

```typescript
import { useThemeStore } from './store/useThemeStore'
import { Moon, Sun } from 'lucide-react'
```

- [ ] **Step 2: 在组件内部读取 store**

在 `function App()` 内的 hooks 声明区追加：

```typescript
const { isDark, toggle } = useThemeStore()
```

- [ ] **Step 3: 更新整体布局背景色**

找到最外层 div：

```typescript
// 改前
<div className="flex h-screen w-screen bg-gray-50 overflow-hidden font-sans">
```

改为：

```typescript
// 改后
<div className="flex h-screen w-screen bg-gray-50 dark:bg-gray-950 overflow-hidden font-sans transition-colors duration-300">
```

- [ ] **Step 4: 更新侧边导航栏 dark 样式**

找到 `<nav>` 元素：

```typescript
// 改前
<nav className="w-20 bg-white border-r border-gray-100 flex flex-col items-center py-8 gap-10 z-10">
```

改为：

```typescript
// 改后
<nav className="w-20 bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800 flex flex-col items-center py-8 gap-10 z-10">
```

- [ ] **Step 5: 在侧边栏底部按钮区域添加主题切换按钮**

找到侧边栏中 `<div className="flex flex-col gap-8 flex-1">` 内部三个导航按钮下方，追加主题切换按钮（在 `</div>` 闭合之前）：

```typescript
<button
  onClick={toggle}
  className="p-3 text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-gray-800 rounded-2xl transition-all hover:scale-105 active:scale-95"
  title={isDark ? '切换亮色模式' : '切换深色模式'}
>
  {isDark ? <Sun size={24} /> : <Moon size={24} />}
</button>
```

- [ ] **Step 6: 更新 header dark 样式**

找到 `<header>` 元素：

```typescript
// 改前
<header className="h-20 bg-white/80 backdrop-blur-md border-b border-gray-100 flex items-center justify-between px-10 z-10">
```

改为：

```typescript
// 改后
<header className="h-20 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-10 z-10">
```

- [ ] **Step 7: 更新 h1 标题颜色**

```typescript
// 改前
<h1 className="text-2xl font-bold text-gray-900 tracking-tight">今天 · 行迹</h1>
```

改为：

```typescript
// 改后
<h1 className="text-2xl font-bold text-gray-900 dark:text-gray-50 tracking-tight">今天 · 行迹</h1>
```

- [ ] **Step 8: 更新统计卡片 dark 样式**

找到 `.map((stat, i) =>` 内部的卡片 div：

```typescript
// 改前
<div key={i} className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100/50 hover:shadow-md transition-shadow">
  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">{stat.label}</p>
  <p className={`text-2xl font-black ${stat.color || 'text-gray-900'}`}>
```

改为：

```typescript
// 改后
<div key={i} className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800 hover:shadow-md transition-shadow">
  <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1">{stat.label}</p>
  <p className={`text-2xl font-black ${stat.color || 'text-gray-900 dark:text-gray-50'}`}>
```

- [ ] **Step 9: 更新时长分布区块 dark 样式**

找到时长分布 section：

```typescript
// 改前
<section className="bg-white p-6 rounded-3xl border border-gray-100/50 space-y-4 shadow-sm">
  <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest px-1">时长分布</h3>
```

改为：

```typescript
// 改后
<section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100/50 dark:border-gray-800 space-y-4 shadow-sm">
  <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest px-1">时长分布</h3>
```

- [ ] **Step 10: 运行开发服务器手动验证**

```bash
npm run dev
```

点击侧边栏月亮图标，确认页面整体切换为深色。

- [ ] **Step 11: 提交**

```bash
git add src/App.tsx
git commit -m "feat: add dark mode toggle and dark styles to App layout"
```

---

### Task 9：为子组件添加深色模式样式

**Files:**
- Modify: `src/components/PomodoroTimer.tsx`
- Modify: `src/components/RecordPanel.tsx`
- Modify: `src/components/ActivityItem.tsx`
- Modify: `src/components/ActiveTask.tsx`

- [ ] **Step 1: 更新 PomodoroTimer.tsx**

找到最外层容器 div：

```typescript
// 改前
<div className="bg-white p-8 rounded-[2.5rem] border border-gray-100 shadow-sm space-y-8 relative overflow-hidden group">
```

改为：

```typescript
// 改后
<div className="bg-white dark:bg-gray-900 p-8 rounded-[2.5rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-8 relative overflow-hidden group">
```

找到大计时器数字 div：

```typescript
// 改前
<div className="text-7xl font-mono font-black text-gray-900 tracking-tighter tabular-nums drop-shadow-sm">
```

改为：

```typescript
// 改后
<div className="text-7xl font-mono font-black text-gray-900 dark:text-gray-50 tracking-tighter tabular-nums drop-shadow-sm">
```

找到三个模式切换按钮中的非激活态 class，在每个按钮中追加 `dark:bg-gray-800 dark:text-gray-500`：

```typescript
// 专注按钮改前
className={`py-3 px-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all ${status === 'focus' ? 'bg-red-50 text-red-600 ring-1 ring-red-100' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}

// 改后
className={`py-3 px-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all ${status === 'focus' ? 'bg-red-50 text-red-600 ring-1 ring-red-100' : 'bg-gray-50 dark:bg-gray-800 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
```

对短休和长休按钮做同样的改动（将 `bg-gray-50 text-gray-400 hover:bg-gray-100` 替换为 `bg-gray-50 dark:bg-gray-800 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700`）。

- [ ] **Step 2: 更新 RecordPanel.tsx**

找到弹窗白色卡片：

```typescript
// 改前
<div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
```

改为：

```typescript
// 改后
<div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
```

找到顶部标题栏：

```typescript
// 改前
<div className="px-6 py-4 flex items-center justify-between border-b border-gray-100 bg-gray-50/50">
  <h3 className="text-lg font-bold text-gray-800">开启新行迹</h3>
```

改为：

```typescript
// 改后
<div className="px-6 py-4 flex items-center justify-between border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50">
  <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">开启新行迹</h3>
```

找到描述输入框：

```typescript
// 改前
className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all text-gray-800 placeholder:text-gray-400"
```

改为：

```typescript
// 改后
className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all text-gray-800 dark:text-gray-100 placeholder:text-gray-400"
```

找到分类按钮的非选中态 class：

```typescript
// 改前
'bg-white border-gray-50 text-gray-400 hover:border-gray-200 hover:text-gray-600'
```

改为：

```typescript
// 改后
'bg-white dark:bg-gray-800 border-gray-50 dark:border-gray-700 text-gray-400 hover:border-gray-200 dark:hover:border-gray-600 hover:text-gray-600'
```

- [ ] **Step 3: 更新 ActivityItem.tsx（先读取文件内容）**

读取文件：

```bash
cat src/components/ActivityItem.tsx
```

在该组件的最外层容器上添加 `dark:bg-gray-900 dark:border-gray-800`，所有 `text-gray-*` 颜色在 dark 模式下调浅一个色阶（如 `text-gray-700` → 加上 `dark:text-gray-300`，`text-gray-400` → `dark:text-gray-500`）。

- [ ] **Step 4: 更新 ActiveTask.tsx（先读取文件内容）**

读取文件：

```bash
cat src/components/ActiveTask.tsx
```

同 ActivityItem，在容器上添加 `dark:bg-gray-900 dark:border-gray-800`，文字颜色加对应 dark 变体。

- [ ] **Step 5: 启动开发服务器，切换深色模式，逐一检查各组件**

```bash
npm run dev
```

确认：番茄钟卡片、弹窗、活动列表在深色模式下均可读、无白色突兀区域。

- [ ] **Step 6: 提交**

```bash
git add src/components/PomodoroTimer.tsx src/components/RecordPanel.tsx src/components/ActivityItem.tsx src/components/ActiveTask.tsx
git commit -m "feat: apply dark mode styles to all components"
```

---

### Task 10：实现键盘快捷键

**Files:**
- Create: `src/hooks/useKeyboardShortcuts.ts`
- Modify: `src/App.tsx`

- [ ] **Step 1: 写失败的测试**

创建 `src/hooks/__tests__/useKeyboardShortcuts.test.ts`：

```typescript
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useKeyboardShortcuts } from '../useKeyboardShortcuts'

function fireKey(key: string, target: HTMLElement = document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

describe('useKeyboardShortcuts', () => {
  it('Space 键触发 onToggleTimer', () => {
    const onToggleTimer = vi.fn()
    renderHook(() =>
      useKeyboardShortcuts({ onToggleTimer, onNewRecord: vi.fn(), onClose: vi.fn() })
    )
    fireKey(' ')
    expect(onToggleTimer).toHaveBeenCalledTimes(1)
  })

  it('n 键触发 onNewRecord', () => {
    const onNewRecord = vi.fn()
    renderHook(() =>
      useKeyboardShortcuts({ onToggleTimer: vi.fn(), onNewRecord, onClose: vi.fn() })
    )
    fireKey('n')
    expect(onNewRecord).toHaveBeenCalledTimes(1)
  })

  it('Escape 键触发 onClose', () => {
    const onClose = vi.fn()
    renderHook(() =>
      useKeyboardShortcuts({ onToggleTimer: vi.fn(), onNewRecord: vi.fn(), onClose })
    )
    fireKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('在 input 中按键不触发快捷键', () => {
    const onToggleTimer = vi.fn()
    renderHook(() =>
      useKeyboardShortcuts({ onToggleTimer, onNewRecord: vi.fn(), onClose: vi.fn() })
    )
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireKey(' ', input)
    expect(onToggleTimer).not.toHaveBeenCalled()
    document.body.removeChild(input)
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npm test -- src/hooks/__tests__/useKeyboardShortcuts.test.ts
```

预期：FAIL，提示 `Cannot find module '../useKeyboardShortcuts'`。

- [ ] **Step 3: 创建 `src/hooks/useKeyboardShortcuts.ts`**

```typescript
// src/hooks/useKeyboardShortcuts.ts
import { useEffect } from 'react'

interface KeyboardShortcuts {
  /** Space 键：开始/暂停番茄钟 */
  onToggleTimer: () => void
  /** N 键：打开新记录面板 */
  onNewRecord: () => void
  /** Escape 键：关闭当前弹窗 */
  onClose: () => void
}

/**
 * 注册全局键盘快捷键
 * - Space  → onToggleTimer
 * - n / N  → onNewRecord
 * - Escape → onClose
 *
 * 当焦点在 input 或 textarea 时不触发，避免干扰文字输入。
 */
export function useKeyboardShortcuts({ onToggleTimer, onNewRecord, onClose }: KeyboardShortcuts) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      switch (e.key) {
        case ' ':
          e.preventDefault()
          onToggleTimer()
          break
        case 'n':
        case 'N':
          onNewRecord()
          break
        case 'Escape':
          onClose()
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onToggleTimer, onNewRecord, onClose])
}
```

- [ ] **Step 4: 运行测试，确认全部通过**

```bash
npm test -- src/hooks/__tests__/useKeyboardShortcuts.test.ts
```

预期：`✓ 4 tests passed`。

- [ ] **Step 5: 在 App.tsx 中集成快捷键**

在 `src/App.tsx` 顶部 import 区域追加：

```typescript
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
```

在组件内 hooks 声明区追加（注意需要访问 `PomodoroTimer` 内部的 toggle 逻辑，这里通过在 App 层暴露一个 ref 方法来实现，但由于 PomodoroTimer 的 toggle 逻辑内嵌，最简单方案是将 `handleToggle` 逻辑提升到 App 层）：

在 `function App()` 内追加：

```typescript
// 快捷键：Space 触发番茄钟 toggle，N 打开记录面板，Esc 关闭面板
// 注意：番茄钟的 isActive 状态由 PomodoroTimer 管理，
// 此处仅通过 showRecordPanel 控制面板开关。
// Space 快捷键通过模拟点击番茄钟按钮实现。
const pomodoroToggleRef = useRef<(() => void) | null>(null)

useKeyboardShortcuts({
  onToggleTimer: () => pomodoroToggleRef.current?.(),
  onNewRecord: () => setShowRecordPanel(true),
  onClose: () => setShowRecordPanel(false),
})
```

在 import 区追加：

```typescript
import { useRef } from 'react'
```

更新 `<PomodoroTimer />` 调用，传入 ref 回调：

```typescript
<PomodoroTimer onRegisterToggle={(fn) => { pomodoroToggleRef.current = fn }} />
```

更新 `PomodoroTimer.tsx`，接受并注册 toggle 函数：

```typescript
// 在 PomodoroTimer 的 props 接口中添加：
interface PomodoroTimerProps {
  onRegisterToggle?: (fn: () => void) => void
}

export function PomodoroTimer({ onRegisterToggle }: PomodoroTimerProps) {
  // ...现有代码...

  // 在组件内 useEffect 中注册：
  useEffect(() => {
    onRegisterToggle?.(handleToggle)
  }, [handleToggle, onRegisterToggle])

  // ...其余代码不变...
}
```

- [ ] **Step 6: 手动测试快捷键**

```bash
npm run dev
```

- 按 `n` 键 → RecordPanel 弹窗打开
- 按 `Escape` → 弹窗关闭
- 按 `Space` → 番茄钟开始/暂停

- [ ] **Step 7: 运行全部测试**

```bash
npm test
```

预期：所有测试通过。

- [ ] **Step 8: 提交**

```bash
git add src/hooks/useKeyboardShortcuts.ts src/hooks/__tests__/useKeyboardShortcuts.test.ts src/App.tsx src/components/PomodoroTimer.tsx
git commit -m "feat: add keyboard shortcuts (Space/N/Esc)"
```

---

## 阶段 7：部署到 Vercel

### Task 11：本地构建验证

**Files:**
- 无新文件，仅验证构建

- [ ] **Step 1: 运行全量测试**

```bash
npm test
```

预期：所有测试通过，无失败。

- [ ] **Step 2: 运行生产构建**

```bash
npm run build
```

预期：`dist/` 目录生成，无 TypeScript 类型错误，无构建报错。若有报错，根据错误信息修复，然后重新运行 build。

- [ ] **Step 3: 本地预览生产构建**

```bash
npm run preview
```

打开浏览器访问 `http://localhost:4173`，确认：
- 应用可正常加载
- 番茄钟、记录面板正常工作
- 深色模式切换正常
- 刷新后数据和主题偏好仍然保留

- [ ] **Step 4: 提交（如果有任何 build 修复）**

```bash
git add -A
git commit -m "fix: resolve build-time type errors for production"
```

---

### Task 12：部署到 Vercel

**Files:**
- 无（Vercel 自动处理，零配置）

- [ ] **Step 1: 安装 Vercel CLI**

```bash
npm install -g vercel
```

验证安装：

```bash
vercel --version
```

预期输出：`Vercel CLI X.X.X`。

- [ ] **Step 2: 登录 Vercel**

```bash
vercel login
```

按提示选择登录方式（GitHub 最方便），完成授权。

- [ ] **Step 3: 首次部署（预览环境）**

在项目根目录运行：

```bash
vercel
```

交互式询问时的回答：
- `Set up and deploy?` → `Y`
- `Which scope?` → 选择你的个人账户
- `Link to existing project?` → `N`
- `What's your project's name?` → `daytrack`（或任意名称）
- `In which directory is your code located?` → `./`（直接回车）
- `Want to modify these settings?` → `N`

Vercel 会自动检测 Vite 框架并使用正确的构建命令。

预期输出末尾：`✅ Preview: https://daytrack-xxxx.vercel.app`

- [ ] **Step 4: 访问预览 URL，验证功能**

打开 Vercel 给出的预览 URL，确认：
- 页面正常加载（无白屏）
- 番茄钟功能正常
- 数据持久化正常（IndexedDB 在浏览器中工作）
- 深色模式切换正常

- [ ] **Step 5: 部署到生产环境**

```bash
vercel --prod
```

预期输出：`✅ Production: https://daytrack.vercel.app`（域名由你的账户名和项目名决定）。

- [ ] **Step 6: 在 README.md 中记录部署 URL**

打开 `README.md`，在文件顶部 `> 一款专注个人行为监控与时间管理的桌面级 Web 应用` 下方追加：

```markdown
> **在线体验：** [https://daytrack.vercel.app](https://daytrack.vercel.app)
```

- [ ] **Step 7: 最终提交**

```bash
git add README.md
git commit -m "docs: add production URL to README"
```

---

## 完成检查清单

完成所有任务后，确认以下各项：

- [ ] `npm test` 全部通过（覆盖 utils、store、hooks）
- [ ] `npm run build` 无报错
- [ ] 深色模式：切换后主题持久化（刷新不丢失）
- [ ] 键盘快捷键：Space / N / Esc 均正常
- [ ] Vercel 生产 URL 可访问，功能完整
- [ ] README 包含在线体验链接
