# mulehang-agent

Mulehang 是基于 Electron、React 和 TypeScript 的 Pi 桌面工作台。此分支只需 Node.js、pnpm 和 Git 即可构建应用。

## Pi 桌面工作台

[完整重构计划与验收清单](docs/plans/2027-01-01-pi-desktop-rewrite.md) · [产品决策](docs/plans/2026-12-31-pi-desktop-workbench.md) · [进程与协议](docs/plans/2027-01-01-pi-desktop-architecture.md)

当前预览版为 `0.2.0-alpha.1`，Windows x64 优先，Linux x64 实验性支持。正式应用源码在 `apps/desktop`。可浏览 Pi 历史、新建和续聊、切换分支、选择模型和权限、编辑文本、审查工作区与本轮改动、添加行评及使用终端。左栏默认跨项目按会话展示，支持置顶、Settle 和撤销。原型 `apps/desktop-prototype` 独立运行，模拟数据不进入正式包。

### 试用

- Linux 解压 tar.gz 后在普通桌面账户运行目录内的 `./mulehang-pi`，保留整个目录。需要可运行 Electron 的图形环境、GTK、NSS 等系统依赖。终端使用 Bash，工作区变更需要 Git。若系统阻止 Chromium 沙箱，请按发行版说明核对用户命名空间和安全策略，不建议禁用沙箱。
- Windows 使用 x64 安装包或解压 ZIP 后运行 `Mulehang Pi.exe`。预览包未签名，尚未完成真实 Windows 安装验收。
- 新建会话时选择工作目录。打开历史会话即可输入，首次发送时自动恢复 Pi，浏览历史无需密钥。桌面使用内置 Pi SDK 1.12.0，凭据、模型与项目信任沿用 Pi CLI。首次访问未经授权的目录会请求确认，桌面授权只在本次运行中有效。
- 侧栏搜索框旁可按进行中、待处理或已置顶筛选。鼠标悬停在会话卡片上可置顶或 Settle。右键或 `Shift+F10` 打开会话菜单。修改 Pi 配置后可在菜单中释放空闲会话，下次使用时自动加载新配置。窗口重新获得焦点时自动更新会话列表。
- 右上角三个按钮依次切换项目操作、终端和侧面板。窗口宽度小于 1120 像素时，项目操作默认收起。可在项目操作中浏览文件、复制分支名、打开 VS Code 或查看工作区变更。输入框内的盾牌按钮用于选择权限模式。
- 对话中点击用时或操作数可展开已完成的工具调用及中间回复。运行中显示实时进度。历史记录只读取工具名和状态，不载入旧工具的原始输出。
- 用左下角的设置按钮或 `Ctrl+,` 打开独立设置窗口。在「工作台」切换主题、紧凑布局和「按项目排列」，在「模型与资源」查看当前运行时已加载的配置。
- `PI_CODING_AGENT_DIR` 可指定 Pi 配置目录。`PI_CODING_AGENT_SESSION_DIR` 可指定会话目录。窗口左上角也可以临时选择会话来源。使用前可复制 Pi 目录进行隔离试用。恢复会话可能追加 Pi 元数据。请勿在 CLI 和桌面同时写同一会话。检测到外部更改时，点击「重新载入」并核对会话与工作区。
- 只读模式仅开放受限文件工具。默认模式允许普通工作区编辑，命令与敏感改动需审批。Auto 对部分包管理命令使用当前模型进行独立无工具审查，模型可能误判，项目脚本可以执行任意代码。完全访问允许本地扩展、MCP 和原生工具运行，仅用于可信项目。权限控制不提供系统级隔离，手动终端和编辑器独立于 Agent 权限。释放会话前请先关闭终端，切换权限会关闭相应终端。编辑器未保存的修改请在退出前保存。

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
