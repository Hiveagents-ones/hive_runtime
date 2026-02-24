# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.node.json", "./tsconfig.app.json"],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from "eslint-plugin-react-x";
import reactDom from "eslint-plugin-react-dom";

export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs["recommended-typescript"],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.node.json", "./tsconfig.app.json"],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```

## 项目简介：
本项目是一款基于 React + TypeScript + Ant Design 构建的前端应用，注重交付质量的低门槛多智能体协作平台，项目遵循模块化、组建化的开发理念，兼顾代码的可维护性与扩展性，为用户提供流畅、高效的交互体验。
## 核心技术：
框架：React19（函数式组件+Hooks开发模式）
类型校验：TypeScript 5.x(强类型约束，提升代码健壮性)
UI组件库：Ant Design 5.x(快速搭建美观、规范的页面)
构建工具：Vite(极速热更新，优化开发与打包效率)
路由管理：React Router 7.x(实现页面路由跳转、权限控制)

## 使用


- 启动调试服务: `npm start`
- 构建 dist: `npm run build`


## 目录结构：
src/
├── api/                 # 接口请求封装（按模块划分，统一管理 API 地址与请求方法）
├── assets/              # 静态资源（图片、字体、全局样式文件）
├── components/          # 公共组件（如 SearchForm、TableCard、EmptyState 等，支持跨页面复用）
├── contexts/            
├── lib/                 # 公共方法
├── pages/               # 业务页面（按功能模块划分文件夹，如 LoginPage/OverviewHistory/）
├── router/              # 路由配置（路由规则、路由守卫、权限路由定义）
├── type/                # TypeScript 类型定义（全局类型、接口、枚举）
├── utils/               # 工具函数（如时间格式化、数据处理、本地存储等）
├── App.tsx              # 根组件
└── main.tsx             # 入口文件
## 核心功能：
1、登录/注册页面：实现用户登录，登录方式：手机号验证、第三方登录、邮箱登录，支持Token持久化存储与无感刷新。
2、首页页面：
3、对话页面：回顾历史消息，用于接收需求；
4、需求展示页面：接收需求模块，屏幕左侧交流，右侧列举需求；
5、团队组建页面：组建Agent模块，推荐agent组成团队；
6、工作页面：当前画面模块、协作历史模块、思考历史模块展示；
7、个人中心页面：个人信息模块、付费管理模块展示。

