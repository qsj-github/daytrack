/// <reference types="vite/client" />

// vite.config.ts define 注入的构建期常量：package.json version
// （用于错误上报的版本归因，见 src/services/errorReporter.ts）
declare const __APP_VERSION__: string
