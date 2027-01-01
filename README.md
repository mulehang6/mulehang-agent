# mulehang-agent

Mulehang 是基于 Electron、React 和 TypeScript 的 Pi 桌面工作台。此分支只需 Node.js、pnpm 和 Git 即可构建应用。

## Pi 桌面工作台

[完整重构计划与验收清单](docs/plans/2027-01-01-pi-desktop-rewrite.md) · [产品决策](docs/plans/2026-12-31-pi-desktop-workbench.md) · [进程与协议](docs/plans/2027-01-01-pi-desktop-architecture.md)

当前预览版为 `0.2.0-alpha.1`，Windows x64 优先，Linux x64 实验性支持。正式应用源码在 `apps/desktop`。可浏览 Pi 历史、新建和续聊、切换分支、选择模型和权限、编辑文本、审查工作区与本轮改动、添加行评及使用终端。左栏默认跨项目按会话展示，支持置顶、Settle 和撤销。原型 `apps/desktop-prototype` 独立运行，模拟数据不进入正式包。

### 试用

- Linux 解压 tar.gz 后在普通桌面账户运行目录内的 `./mulehang-pi`，保留整个目录。需要可运行 Electron 的图形环境、GTK、NSS 等系统依赖。终端使用 Bash，工作区变更需要 Git。若系统阻止 Chromium 沙箱，请按发行版说明核对用户命名空间和安全策略，不建议禁用沙箱。
- Windows 使用 x64 安装包或解压 ZIP 后运行 `Mulehang Pi.exe`。预览包未签名，尚未完成真实 Windows 安装验收。
- 无密钥可以浏览历史。新建会话选工作目录，已有会话点击「连接 Pi」。凭据和模型沿用 Pi CLI。设置页能查看会话位置、信任和可用资源。变更配置后断开再连接。桌面使用内置 Pi SDK 1.12.0。
- `PI_CODING_AGENT_DIR` 可指定 Pi 配置目录。`PI_CODING_AGENT_SESSION_DIR` 可指定会话目录。窗口左上角也可以临时选择会话来源。使用前可复制 Pi 目录进行隔离试用。连接可能追加 Pi 元数据。请勿在 CLI 和桌面同时写同一会话。发现外部更改时先保留草稿，断开并刷新后核对会话与工作区。
- 只读模式仅开放受限文件工具。默认模式允许普通工作区编辑，命令与敏感改动需审批。Auto 对部分包管理命令使用当前模型进行独立无工具审查，模型可能误判，项目脚本可以执行任意代码。完全访问允许本地扩展、MCP 和原生工具运行，仅用于可信项目。权限控制不提供系统级隔离，手动终端和编辑器独立于 Agent 权限。断开会话或切换权限会关闭相应终端。编辑器未保存的修改请在退出前保存。

### 构建和验证

需要 Node.js 24.12+、pnpm 11.25.0 和 Git。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm test:cli
```

安装依赖后，在仓库根目录运行 `pnpm desktop`，也可以使用 IntelliJ IDEA 的 `desktop` 运行配置。该命令会先检查类型并生成主进程、预加载脚本、界面和 Pi worker，再打开开发版。若 Windows PowerShell 阻止运行 `pnpm.ps1`，可使用 `pnpm.cmd desktop`。

在目标平台运行 `pnpm package:win`、`pnpm package:win:zip` 或 `pnpm package:linux`。首次打包会下载 Electron 和打包工具，产物在 `release/`。打包检查将运行时复制到仓库外，用 CLI 写入临时会话并核对 worker 读取的记录。

`node scripts/desktop-smoke.cjs <可执行文件路径>` 会短时启动应用，使用临时 HOME、本地测试模型接口和 Git 目录验证常用操作。仅在允许启动桌面应用的环境中运行。CI 中的安装和卸载演练只在可抛弃的 Windows 托管运行器上执行。实测范围和回退步骤见[验收记录](docs/plans/2027-01-01-pi-desktop-rewrite.md)。

## 旧版归档

旧版 KMP 源码、构建脚本和开发文档保存在 [backup/KMP](https://github.com/mulehang6/mulehang-agent/tree/backup/KMP)（快照 `e57121b`）。需要复现旧版时，可以在仓库根目录执行以下命令，在独立工作目录检出快照。

```sh
git fetch origin refs/heads/backup/KMP
git worktree add --detach ../worktrees/mulehang-kmp FETCH_HEAD
```

请按快照内的 README 构建旧版。Git 快照只包含项目文件，个人配置和会话需单独备份。
