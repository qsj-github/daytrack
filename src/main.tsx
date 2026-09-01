import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
// KaTeX 样式全局引入：renderMathHtml 被题目/错题/AI 等多个（含懒加载）模块使用，
// 单点挂在 PracticeCard 上会让错题本等 chunk 缺失公式样式
import 'katex/dist/katex.min.css'
// 全局错误上报在 render 前安装：尽早覆盖启动期未捕获异常
import { installErrorReporter } from './services/errorReporter'

installErrorReporter()

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in document')
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
