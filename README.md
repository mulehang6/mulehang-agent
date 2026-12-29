# mulehang-agent

一个基于 Kotlin Multiplatform、Compose Multiplatform Desktop 与 JetBrains Koog 1.5.0 的 Windows Desktop first agent 应用仓库。

## 当前主线

仓库当前主线只有两部分：

1. `shared/`：按 `agent`、`chat`、`session`、`settings`、`tool` 功能域组织跨平台契约与 JVM 实现
2. `desktopApp/`：按 `bootstrap`、`chat`、`tool`、`design`、`platform` 功能域组织 Desktop UI 与窗口生命周期

## 项目导航

- [Gradle 版本目录](gradle/libs.versions.toml) 统一维护 Kotlin、Compose、Jewel、Koog、SQLDelight 及各模块的依赖版本。
- [Islands 设计规范](docs/design/islands.md) 说明工具和问答详情的视觉层级与交互区域。
- [桌面聊天组件](desktopApp/src/main/kotlin/com/agent/app/chat/component) 包含时间线、命令补全和编辑器。会话事件、流式增量和草稿逻辑位于 [chat/state](desktopApp/src/main/kotlin/com/agent/app/chat/state)。
- [资源加载器](shared/src/jvmMain/kotlin/com/agent/shared/agent/resource) 负责发现命令、技能和扩展。项目资源仅在工作区获信任后加载。
- [独立界面原型](agent-ui-prototype1) 使用 React 与 Ring UI，独立执行 `pnpm build` 和 `pnpm lint`。
- [实施与验证记录](docs/plans/) 和 [历史总结](docs/summary/) 按日期归档。

## 编辑对话

在消息开头输入 `/` 可以搜索命令，输入 `@` 可以引用工作区文件。用方向键选择，Enter 或 Tab 插入，Esc 收起，Shift+Enter 换行。插入命令后仍可补充参数。发送模板命令会先将模板展开到草稿，再次发送才会请求模型。`/reload` 在本地重载资源。

## 本地配置

配置采用双层 JSON：

1. AI配置：`~/.mulehang/settings.json`
2. 示例文件：`./.mulehang/settings.json.example`

优先级固定为：`环境变量 > 项目级配置 > 用户级配置 > 默认值`

自定义 OpenAI-compatible 模型不会按模型名推断思考能力。需要时，在对应 `models[]` 项中声明 `reasoningEfforts`（可选值为 `none`、`low`、`medium`、`high`、`xhigh`、`max`）和可选的 `defaultReasoningEffort`；后者必须出现在前者列表中。值会按 `providerType` 原样编码到相应请求字段，因此仅声明目标服务实际支持的档位。省略 `reasoningEfforts` 表示不声明能力，空数组表示明确关闭思考等级。

## 环境要求

使用 JetBrains Runtime 25（JDK 25）、Gradle Wrapper、Kotlin 2.5.0、Compose Multiplatform 1.13.0 与 Jewel `0.43.0-263.9005.84`。Gradle JVM 与运行时都必须指向 JBR 25；当前只聚焦 Windows Desktop，不启动开发服务器。

本地 JCEF 路径写在根目录未提交的 `.env` 中：以 `.env.example` 为模板，将 `JCEF_HOME` 指向带 JCEF 的 JBR 25。构建会自动读取该值；`-PjcefHome` 与系统 `JCEF_HOME` 可覆盖它，CI 不依赖本地 `.env`。

## 构建与测试

```powershell
.\gradlew.bat :shared:check :desktopApp:test
.\gradlew.bat :desktopApp:compileKotlin
.\gradlew.bat :desktopApp:packageDistributionForCurrentOS
```

`:shared:check` 会校验 SQLDelight 迁移。版本化结构快照位于 `shared/src/commonMain/sqldelight/databases/`，仅包含空表和索引。

`TimelineRenderingTest` 使用离屏 Compose 场景验证命令选择与发送，并将明暗主题图片写入 `desktopApp/build/verification/`。`StreamingEntryUpdateTest` 用同一条会话对照完整重建和连续片段更新，报告中位耗时，范围仅限状态归并。可用下列命令单独复测。

```powershell
.\gradlew.bat :desktopApp:test --tests "*StreamingEntryUpdateTest" --rerun --info
```
