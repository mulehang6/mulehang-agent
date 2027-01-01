# Repository Guidelines

## 项目结构与边界

本分支开发 Windows 优先的 Electron、React、TypeScript 桌面工作台，Linux x64 为实验性支持。旧版工程和构建说明保存在 `backup/KMP`。

- `apps/desktop/src/main` 管理窗口、项目授权、会话和子进程。通过 `preload` 暴露命名操作，主进程验证请求来源和参数。
- `apps/desktop/src/renderer` 实现 React 工作台。渲染进程只通过桌面接口访问本地资源。
- `packages/contracts` 定义跨进程协议与运行时校验，不引用 Electron、Node.js 或 Pi 专有类型。
- `packages/pi-runtime` 对接 Pi SDK，负责会话、模型、工具权限和扩展。运行时可独立于 Electron 测试。
- `packages/workspace` 负责文件访问、路径保护、版本冲突和 Git 变更读取。
- `apps/desktop-prototype` 和 `agent-ui-prototype1` 是独立 Web 原型。正式应用不导入原型的模拟数据或审批逻辑。
- `docs/` 存放设计、计划、总结和参考资料。同级目录的参考项目可用于分析，禁止修改。

## 构建、测试与检查

使用 Node.js 24.12+、pnpm 11.25.0 和 Git。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm test:cli
```

`pnpm build` 包含类型检查。`pnpm test:cli` 使用已构建的 worker 和临时 Pi 目录。原型行为测试单独执行 `node --test "apps/desktop-prototype/test/*.test.ts"`。在 `agent-ui-prototype1/` 下使用 `pnpm build` 和 `pnpm lint`。

优先运行与改动范围匹配的最小任务。先查看适用的 IDE 运行配置。不要启动 Desktop、Vite 或其他长期运行服务。完成后检查受影响文件的问题与 diff。

## 编码与测试规范

TypeScript 使用严格模式、两个空格缩进、单引号。类型和组件使用 `PascalCase`，变量和函数使用 `camelCase`。给类和函数写适当长度的注释，说明约束和原因。

每个文件围绕单一职责组织。入口组件和状态门面负责装配，分离渲染、交互策略、平台适配和状态转换。不要为了减少行数引入无意义的透传包装。按职责拆分时同步迁移测试。

测试使用 `node:test` 和 `node:assert/strict`。文件名与被测主题对应。新功能与缺陷修复覆盖错误分支和状态流转。涉及 Pi、文件和终端的测试使用隔离的临时目录和合成数据。

## 配置、文档与交付

模型、凭据和会话沿用 Pi CLI 的配置，桌面偏好单独保存。禁止提交密钥、Token、用户配置、日志或真实本机路径。新增配置项同步更新对应说明和示例，示例只用占位值。

设计、实施与总结等计划文档统一置于 `docs/plans/`。历史文档保存在 `backup/superpower-docs`。未经明确授权不得提交。Git 提交使用 `type(scope): summary` 格式，type 和 scope 用英文，summary 用中文，必要时分组。PR 使用中文说明目的、实现和验证，视觉变化附截图。

涉及界面 UI 工作时使用 emil-design-eng，并遵循 [Islands 设计规范](docs/design/islands.md)。worktree 新建到 [worktrees](../worktrees) 下。
