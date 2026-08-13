# DCP Forge Web Client

DCP Forge 流程管理系统的前端客户端项目。基于 React + Vite + TypeScript 构建，采用 Feature-Sliced Design (FSD) 的简化版架构。

## 📁 目录结构说明

```text
client/
├── public/                 # 静态资源目录（不做构建处理）
│   └── vite.svg            # 示例文件
├── src/
│   ├── assets/             # 静态资源目录（需构建处理）
│   │   ├── images/         # 图片资源 (png, jpg, svg)
│   │   ├── fonts/          # 字体文件
│   │   └── styles/         # 全局样式文件
│   ├── components/         # 公共组件库
│   │   └── ui/             # 基础 UI 组件（如 Button, Input）
│   ├── features/           # 核心业务功能模块（按领域划分）
│   │   ├── auth/           # 认证模块（登录页等）
│   │   ├── flow/           # Forge Flow 流程管理模块
│   │   ├── asset/          # Forge Asset 资产管理模块
│   │   ├── pipeline/       # Forge Pipeline 管线配置模块
│   │   └── dcc/            # Forge DCC 内嵌工具模块
│   ├── layouts/            # 页面布局组件
│   │   ├── MainLayout.tsx  # 主应用布局（侧边栏 + 顶部导航）
│   │   └── AuthLayout.tsx  # 认证页布局（全屏居中）
│   ├── routes/             # 路由配置
│   │   └── index.tsx       # 路由定义与懒加载配置
│   ├── store/              # 全局状态管理 (Zustand/Redux)
│   ├── utils/              # 通用工具函数
│   ├── App.tsx             # 根组件
│   └── main.tsx            # 入口文件
├── index.html              # HTML 模板
└── package.json            # 项目配置与依赖
```

## ❓ 关于 `public` 与 `src/assets` 的区别

### 📂 `public/` 文件夹
**用途**：存放**不需要**经过 Vite 构建工具处理的静态资源。
*   **构建行为**：在执行 `npm run build` 时，该文件夹下的所有文件会被**原封不动**地复制到打包输出目录（通常是 `dist/`）的根目录下。
*   **访问方式**：在代码中通过绝对路径访问。
    *   例如：`public/logo.png` -> 在组件中 `<img src="/logo.png" />`
*   **适用场景**：
    *   `favicon.ico`
    *   `robots.txt`
    *   不需要被压缩、哈希化的第三方库文件
    *   动态加载的配置文件（如 `config.json`，部署后可修改）

### 📂 `src/assets/` 文件夹
**用途**：存放**需要**经过 Vite 构建工具处理的静态资源。
*   **构建行为**：会被 Vite 编译、压缩，并且文件名通常会加上 Hash 值（如 `logo.2d3f4a.png`）以利用浏览器缓存。
*   **访问方式**：在代码中通过 `import` 导入。
    *   例如：`import logo from './assets/images/logo.png'` -> `<img src={logo} />`
*   **适用场景**：
    *   项目内部使用的图片、图标
    *   字体文件
    *   全局或模块化的 CSS/SCSS 文件

## 🚀 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build
```
