# Mulehang 界面原型

本目录是独立的 React、Ring UI 和 Vite 设计原型。生产桌面应用位于 [desktopApp](../desktopApp)。

| 入口 | 用途 |
| --- | --- |
| `index.html` | 主工作区 |
| `timeline.html` | 聊天时间线 |
| `settings.html` | 设置面板 |

在本目录执行以下命令，三个入口都会输出到 `dist/`。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm lint
```

当前使用 TypeScript 6.0.3，因为 typescript-eslint 8.77.0 需要 TypeScript 6 的编译器 API。Ring UI 依赖的 react-waypoint 10.3.0 声明的 React 支持范围止于 18，安装 React 19 时 pnpm 会提示 peer 版本不匹配。
