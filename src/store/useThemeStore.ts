import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface ThemeState {
  isDark: boolean
  toggle: () => void
}

/**
 * 主题状态管理 Store
 * 使用 persist 中间件将偏好保存到 localStorage，实现跨会话持久化
 */
export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      isDark: false,
      // 切换深色模式 Action
      toggle: () =>
        set((state) => {
          const next = !state.isDark
          // 同步操作 DOM，为 html 标签添加/移除 'dark' class
          // 这是 Tailwind darkMode: 'class' 策略的核心
          document.documentElement.classList.toggle('dark', next)
          return { isDark: next }
        }),
    }),
    {
      name: 'daytrack-theme', // localStorage 中的 key
      // 关键：当应用加载并从本地恢复状态后（Rehydrate），执行此回调同步 DOM 状态
      // 解决“虽然状态是 dark，但页面初次加载时由于 DOM 没 class 导致显示亮色”的问题
      onRehydrateStorage: () => (state) => {
        if (state?.isDark) {
          document.documentElement.classList.add('dark')
        }
      },
    }
  )
)
