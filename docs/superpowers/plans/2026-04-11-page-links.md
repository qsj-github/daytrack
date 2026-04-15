# 页面链接 [[page]] 功能设计

**状态**: 开发中
**优先级**: P0
**日期**: 2026-04-11

## 1. 功能概述

在编辑器中输入 `[[` 可触发页面链接菜单，选择页面后插入 `[[页面标题]]` 格式的链接文本。

## 2. 用户交互流程

1. **触发**: 在编辑器中输入 `[[`
2. **菜单**: 弹出页面选择菜单，显示所有页面列表
3. **搜索**: 继续输入可过滤页面列表
4. **选择**: 点击或按 Enter 选择页面
5. **插入**: 插入 `[[页面标题]]` 格式文本
6. **点击**: 选中链接文本后点击可跳转到目标页面

## 3. UI 设计

```
┌─────────────────────────────────┐
│ 在这里输入你的想法...            │
│                                 │
│ 参考 [[会议记录]] 的格式         │  ← 输入 [[ 后弹出菜单
│                                 │
│ ┌─────────────────────────┐     │
│ │ 🔗 链接到页面            │     │
│ ├─────────────────────────┤     │
│ │ 📄 会议记录        文档  │     │
│ │ 📄 项目计划        文档  │     │
│ │ 📄 2026-04-01    日志   │     │
│ └─────────────────────────┘     │
└─────────────────────────────────┘
```

## 4. 当前实现状态

### 已完成
- [x] BlockEditor 组件添加 `[[` 检测逻辑
- [x] 页面选择菜单 UI
- [x] 键盘导航（上下箭头、Enter、Esc）
- [x] 选中页面后插入 `[[页面标题]]` 文本

### 待完成
- [ ] 点击链接文本时解析并跳转
- [ ] 链接文本样式优化（可点击提示）
- [ ] 菜单按搜索过滤

## 5. 技术实现

### 核心逻辑

```typescript
// 检测 [[ 模式
const handleInput = (e: Event) => {
  const textBefore = getTextBeforeCursor();
  if (textBefore.endsWith('[[')) {
    showLinkMenu();
  } else if (textBefore.includes('[[') && !textBefore.includes(']]')) {
    updateQuery(textBefore.split('[[')[1]);
  }
};

// 插入链接
const insertPageLink = (page: Page) => {
  const newText = textBefore.substring(0, linkStart) + `[[${page.title}]]` + textAfter;
  textNode.textContent = newText;
};
```

### CSS 样式

```css
.page-link {
  color: #6366f1;
  background: rgba(99, 102, 241, 0.1);
  border-radius: 0.25rem;
  cursor: pointer;
}
```

## 6. 后续优化

- [ ] 使用 BlockNote 原生 Inline node 扩展
- [ ] 实现链接预览功能（hover 显示页面摘要）
- [ ] 支持双向链接（反向引用）
