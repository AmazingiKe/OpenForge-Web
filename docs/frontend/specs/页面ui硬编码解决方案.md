# 颜色规范 Color Tokens

---

## 核心原则

1. **禁止硬编码颜色**：任何组件、页面中不得出现 `bg-[#295E73]`、`style={{ color: '#295E73' }}` 等形式，无论是内联样式还是 Tailwind 任意值均不允许。

2. **统一出口**：所有颜色只在 `tailwind.config.js` 的 `theme.extend.colors` 中定义一次。需要修改某个颜色时，只改这一个文件，全局自动生效。

3. **语义命名，不以色值命名**：Token 名称描述的是用途而非颜色本身。例如用 `danger` 而不是 `red`，用 `primary-dark` 而不是 `dark-green`。这样即使将来换色，类名无需变动。

4. **新增颜色必须先注册**：遇到色卡以外的颜色需求，先在配置文件中新增 Token 并对齐设计稿，再在组件中使用，不允许直接写色值应急。

5. **不允许语义混用**：`danger` 只用于错误/删除/危险场景，不得因为"颜色好看"挪作他用。Token 的语义一旦混乱，后续维护和批量替换将失去意义。

6. **AI 生成代码须人工审查**：使用 AI 工具（Copilot、ChatGPT 等）生成的组件代码，提交前必须检查是否引入了硬编码颜色，AI 不感知 Token 体系，容易自行生成色值。


---

## 品牌色

| Token | 色值 | 用途 | 类名示例 |
|-------|------|------|----------|
| `primary` | `#295E73` | 主按钮、链接、选中态、导航 | `bg-primary` / `text-primary` |
| `primary-light` | `#7EADBF` | 次级按钮、图标、辅助强调 | `bg-primary-light` |
| `primary-pale` | `#C1D6D9` | 浅色背景、标签、hover 底色 | `bg-primary-pale` |
| `primary-dark` | `#012326` | 深色顶栏、侧边栏、强调背景 | `bg-primary-dark` |

## 功能色

| Token | 色值 | 用途 | 类名示例 |
|-------|------|------|----------|
| `danger` | `#BF463B` | 错误、删除、危险操作 | `text-danger` / `bg-danger` |
| `danger-light` | `#F9ECEB` | 错误浅背景、表单报错区 | `bg-danger-light` |

## 文字色

| Token | 色值 | 用途 | 类名示例 |
|-------|------|------|----------|
| `text-base` | `#012326` | 主要正文 | `text-text-base` |
| `text-secondary` | `#295E73` | 次要文字、描述 | `text-text-secondary` |
| `text-muted` | `#7EADBF` | 辅助说明、占位符 | `text-text-muted` |
| `text-disabled` | `#C1D6D9` | 禁用状态 | `text-text-disabled` |
| `text-inverse` | `#FFFFFF` | 深色背景上的文字 | `text-text-inverse` |

## 背景色

| Token | 色值 | 用途 | 类名示例 |
|-------|------|------|----------|
| `bg-base` | `#FFFFFF` | 页面底色 | `bg-bg-base` |
| `bg-card` | `#FFFFFF` | 卡片、弹窗背景 | `bg-bg-card` |
| `bg-subtle` | `#C1D6D9` | 斑马纹、悬停背景 | `bg-bg-subtle` |
| `bg-dark` | `#012326` | 深色顶栏、侧边栏 | `bg-bg-dark` |

## 边框色

| Token | 色值 | 用途 | 类名示例 |
|-------|------|------|----------|
| `border-base` | `#C1D6D9` | 默认边框 | `border-border-base` |
| `border-strong` | `#7EADBF` | 强调边框 | `border-border-strong` |
| `border-focus` | `#295E73` | 焦点态边框 | `focus:border-border-focus` |
| `border-danger` | `#BF463B` | 报错边框 | `border-border-danger` |

---

## tailwind.config.js
```js
colors: {
  primary: {
    DEFAULT: '#295E73',
    light:   '#7EADBF',
    pale:    '#C1D6D9',
    dark:    '#012326',
  },
  danger: {
    DEFAULT: '#BF463B',
    light:   '#F9ECEB',
  },
  'text-base':      '#012326',
  'text-secondary': '#295E73',
  'text-muted':     '#7EADBF',
  'text-disabled':  '#C1D6D9',
  'text-inverse':   '#FFFFFF',
  'bg-subtle':      '#C1D6D9',
  'bg-dark':        '#012326',
  'border-base':    '#C1D6D9',
  'border-strong':  '#7EADBF',
  'border-focus':   '#295E73',
  'border-danger':  '#BF463B',
}
```