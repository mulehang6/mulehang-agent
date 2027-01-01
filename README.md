# mulehang-agent

Windows 优先的桌面 Agent 工作台。重构分支保留旧 Kotlin 工程，新的 Electron + React + TypeScript 应用只接入 Pi。

## Pi 桌面重构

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

`pnpm desktop` 打开开发版。在目标平台运行 `pnpm package:win`、`pnpm package:win:zip` 或 `pnpm package:linux`。首次打包会下载 Electron 和打包工具，产物在 `release/`。打包检查将运行时复制到仓库外，用 CLI 写入临时会话并核对 worker 读取的记录。

`node scripts/desktop-smoke.cjs <可执行文件路径>` 会短时启动应用，使用临时 HOME、本地测试模型接口和 Git 目录验证常用操作。仅在允许启动桌面应用的环境中运行。CI 中的安装和卸载演练只在可抛弃的 Windows 托管运行器上执行。实测范围和回退步骤见[验收记录](docs/plans/2027-01-01-pi-desktop-rewrite.md)。

## 旧版 Kotlin 工程

旧版生产入口基于 Kotlin Multiplatform、Compose Multiplatform Desktop 与 JetBrains Koog 1.0.0，包含两个模块。

1. `shared/`：按 `agent`、`chat`、`session`、`settings`、`tool` 功能域组织跨平台契约与 JVM 实现
2. `desktopApp/`：按 `bootstrap`、`chat`、`tool`、`design`、`platform` 功能域组织 Desktop UI 与窗口生命周期

### 旧版文档入口

1. `docs/superpowers/specs/2026-07-15-project-package-structure-refactor-design.md`
2. `docs/superpowers/plans/2026-07-15-project-package-structure-refactor-implementation-plan.md`
3. `docs/superpowers/specs/2026-05-26-kmp-desktop-reset-design.md`
4. `docs/superpowers/plans/2026-05-26-kmp-desktop-reset-implementation-plan.md`

### 旧版本地配置

配置采用双层 JSON：

1. AI配置：`~/.mulehang/settings.json`
2. 示例文件：`./.mulehang/settings.json.example`

优先级固定为：`环境变量 > 项目级配置 > 用户级配置 > 默认值`

自定义 OpenAI-compatible 模型不会按模型名推断思考能力。需要时，在对应 `models[]` 项中声明 `reasoningEfforts`（可选值为 `none`、`low`、`medium`、`high`、`xhigh`、`max`）和可选的 `defaultReasoningEffort`；后者必须出现在前者列表中。值会按 `providerType` 原样编码到相应请求字段，因此仅声明目标服务实际支持的档位。省略 `reasoningEfforts` 表示不声明能力，空数组表示明确关闭思考等级。

### 旧版环境要求

使用 JetBrains Runtime 25（JDK 25）、Gradle Wrapper、Kotlin 2.3.20、Compose Multiplatform 1.11.0 与 Jewel `0.39.1-262.9437.29`。Gradle JVM 与运行时都必须指向 JBR 25；当前只聚焦 Windows Desktop，不启动开发服务器。

本地 JCEF 路径写在根目录未提交的 `.env` 中：以 `.env.example` 为模板，将 `JCEF_HOME` 指向带 JCEF 的 JBR 25。构建会自动读取该值；`-PjcefHome` 与系统 `JCEF_HOME` 可覆盖它，CI 不依赖本地 `.env`。

### 旧版构建与测试

```powershell
.\gradlew.bat :shared:jvmTest :desktopApp:test
.\gradlew.bat :desktopApp:compileKotlin
.\gradlew.bat :desktopApp:packageDistributionForCurrentOS
```
