# reset.css 导致全页面布局紧凑问题

## 1. 问题现象

### 1.1 表现

- **位置**：全站所有页面
- **触发**：提交 `50a78fabc` 之后
- **症状**：页面整体变紧凑，内容「缩成一团」，间距异常缩小，布局观感异常

### 1.2 涉及入口

- 主应用：`client/index.html` → `main.tsx` → `client/index.css`
- DCC 应用：`client/dcc.html` → `dcc-main.tsx` → `client/src/index.css`

---

## 2. 根因分析

### 2.1 引入 reset.css

提交 `50a78fabc` 在修复「顶部栏透明、黑边、动画失效」时，将 `reset.css` 加入主应用入口：

```css
/* client/index.css 变更 */
@import "./src/styles/tokens.css";
@import "./src/styles/reset.css";   /* 新增 */
@import "./src/styles/typography.css";
@import "./src/styles/utilities.css";
```

### 2.2 reset.css 的激进重置

`client/src/styles/reset.css` 包含：

```css
*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

/* 表单元素 */
button, input, optgroup, select, textarea {
  font-family: inherit;
  font-size: 100%;
  line-height: 1.15;   /* 偏紧凑 */
  margin: 0;
}
```

### 2.3 与 Tailwind Preflight 的冲突

- **Tailwind v4** 的 `@import "tailwindcss"` 已自动注入 Preflight（含 `* { margin: 0; padding: 0 }`）
- Preflight 位于 `@layer base`，优先级较低
- 自定义 `reset.css` 为**无层样式**，优先级高于 `@layer base`，会覆盖 Preflight
- 叠加 `line-height: 1.15` 等额外规则，导致布局更紧凑

### 2.4 根因小结

| 因素 | 说明 |
|------|------|
| 重复重置 | Tailwind Preflight 已提供基础重置，自定义 reset 冗余 |
| 层叠冲突 | 无层 reset 覆盖 Preflight，破坏预期布局 |
| 额外规则 | `line-height: 1.15` 等使排版更紧凑 |

---

## 3. 修复方案

### 3.1 实施修复

从两个入口移除 `reset.css` 导入：

**client/index.css**：
```diff
 @import "tailwindcss";
 @import "./src/styles/tokens.css";
-@import "./src/styles/reset.css";
 @import "./src/styles/typography.css";
 @import "./src/styles/utilities.css";
```

**client/src/index.css**：
```diff
 @import "tailwindcss";
 @import "./styles/tokens.css";
-@import "./styles/reset.css";
 @import "./styles/typography.css";
 @import "./styles/utilities.css";
```

### 3.2 保留的样式文件

- `tokens.css`：设计 Token（颜色、间距等）
- `typography.css`：字体、标题等排版
- `utilities.css`：项目工具类

Tailwind Preflight 已覆盖基础重置需求，无需额外 reset。

---

## 4. 后期注意事项

### 4.1 样式引入原则

1. **慎用自定义 reset**：Tailwind v4 已内置 Preflight，除非有明确需求，不要引入额外 reset
2. **自定义 base 样式用 @layer base**：若需覆盖 Preflight，应放入 `@layer base`，避免无层样式覆盖导致优先级混乱
3. **导入顺序**：`tailwindcss` → `tokens` → `typography` → `utilities`，保持设计系统层级清晰

### 4.2 修改全局样式时的检查清单

- [ ] 是否与 Tailwind Preflight 冲突？
- [ ] 新样式是否应放入 `@layer base`？
- [ ] 修改后是否影响主应用与 DCC 两个入口？
- [ ] 全站布局/排版是否有异常？

### 4.3 IDE 相关

Tailwind v4 的 `@theme`、`@custom-variant` 等 at-rule 可能被 IDE 标为「Unknown at rule」。项目已配置 `.vscode/settings.json`：

```json
{
  "css.lint.unknownAtRules": "ignore"
}
```

可减少误报，不影响构建。

### 4.4 相关文件索引

| 文件 | 说明 |
|------|------|
| `client/index.css` | 主应用样式入口 |
| `client/src/index.css` | DCC 应用样式入口 |
| `client/src/styles/reset.css` | 自定义 reset（已不再被主/DCC 入口引用） |
| `client/src/styles/tokens.css` | 设计 Token |
| `client/src/styles/typography.css` | 排版基础样式 |
| [Tailwind Preflight 文档](https://tailwindcss.com/docs/preflight) | Preflight 行为说明 |

---

*文档编写日期：2026-03-10*
