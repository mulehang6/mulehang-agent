# Mulehang 桌面重构架构方案

2027-01-01 · 设计提案，已验证部分 Pi 会话行为。产品范围见[工作台设计决策](2026-12-31-pi-desktop-workbench.md)。

**首个可用版本要跑通一条真实路径。** 从 Pi CLI 已有的会话进入工作台，发送一次请求，查看工具调用，决定是否执行，检查文件变化，退出后在 CLI 中继续。Windows 优先。旧版归档在 `backup/KMP`，交互原型保留作对照。

## 1. 工程组织

根目录采用 pnpm workspace、TypeScript 严格模式和 ESM。第一阶段只纳入下列正式应用和包。已有原型继续独立构建。

| 位置 | 职责 | 依赖方向 |
| --- | --- | --- |
| `apps/desktop/src/main` | Electron 窗口、目录授权、会话路由、子进程、用户文件与终端操作 | contracts、workspace |
| `apps/desktop/src/preload` | 通过 contextBridge 暴露逐项列出的操作及事件订阅 | contracts |
| `apps/desktop/src/renderer` | React 工作台、交互状态、时间线和 Diff 视图 | contracts、preload 提供的接口 |
| `packages/contracts` | 传输对象、运行时校验、错误码、协议版本和事件归并测试样例 | 无 Electron、Pi 或 Node 专有类型 |
| `packages/pi-runtime` | 独立 Node.js 模块，唯一导入 Pi SDK 的业务包。处理会话、资源、模型、审批及事件映射 | contracts、Pi SDK |
| `packages/workspace` | 文件读写、Git 比较、快照和路径校验，供主进程和运行时调用 | contracts、Node.js |

桌面应用另有一个很薄的 worker 入口，负责把 Electron 的进程消息绑定到 pi-runtime。运行时本身可以独立在 Node 中测试。只适配 Pi，无需多 Agent 提供商接口。采用单一版本的 SDK 和锁文件，升级时复跑 CLI 互通测试。

## 2. 进程和生命周期

```text
React renderer ── window.mulehang ── preload
                                       │ IPC
                                  Electron main
                                  ├── 工作区文件、Git、终端
                                  ├── 桌面偏好、会话目录索引
                                  └── 活跃会话对应的 utility process
                                        └── Pi runtime → AgentSession → 工具 / 扩展
```

桌面端参考 [Pi Web 的会话生命周期](https://github.com/agegr/pi-web/blob/main/docs/agents/sessions.md) 和[启动逻辑](https://github.com/agegr/pi-web/blob/main/lib/rpc-manager.ts)，通过 Electron IPC 连接本地 Pi SDK。`pnpm desktop` 构建后直接打开工作台。

- 浏览历史只读取会话快照。发送消息、选择模型、打开文件或终端等需要运行时的操作会按需恢复 Pi。同一会话并发请求共用一次启动，取消授权或启动失败后可重试，保留草稿。Pi 已信任的目录、当次主动选择或确认过的目录免重复确认。Auto 和完全访问仍需明确确认。
- 每分钟检查一次后台会话。已持久化的默认权限会话空闲满十分钟，且没有运行任务、待处理请求、排队消息、待审查变更、错误或终端时释放。下次操作时重新读取磁盘状态。前台会话保持可用。
- 设置使用单独的模态 BrowserWindow。主进程核对窗口、主帧及 URL，设置窗口只能读取外观和当前模型、资源摘要，写入主题、紧凑布局与排列方式。工作台通过事件同步偏好。窗口重新获得焦点时更新会话列表。
- 主进程以规范化后的会话文件路径登记唯一写入者。新会话先分配临时句柄，在 Pi 确认文件存在后完成映射。按需启动会话进程，历史列表只经短生命周期的目录查询任务读取元数据，不为每个历史会话加载扩展。
- 首选 Electron `utilityProcess.fork`。每个在执行或持有交互请求的会话拥有独立进程，以正确的 cwd 启动，防止扩展共享全局状态或互相改变进程目录。代价是额外内存。首轮在 Windows 打包环境测 1、3、5 个活跃会话的启动、常驻内存和释放，验证 Node 版本、原生依赖、可执行文件路径和扩展加载。
- 如果 Electron 内置 Node 无法兼容关键扩展，保留同一协议，改用固定版本 Node 子进程。首版只交付一条验证通过的启动路径。进程隔离用于故障控制，扩展仍可能具备当前用户权限。
- 切换侧栏只切换视图订阅。运行中、待审批、队列非空的会话保留运行时。空闲且无人查看时先确认没有未完成的 Pi 工作，再释放资源。退出时停止接收新请求，处理取消，等待 `runtime.dispose()` 完成，包括待写入的凭据。无托盘守护、任务调度器或自动重放。
- 窗口重载后从主进程重建视图。worker 崩溃时将未确认操作标为「结果未知」，重新读会话和工作区，再由用户决定是否继续。不同会话操作同一目录仍共享文件，工作树隔离由用户或 Pi 扩展提供。

## 3. IPC 协议 v1

使用 `contextIsolation: true`、`sandbox: true` 和 `nodeIntegration: false`。preload 只暴露命名方法，屏蔽 Electron event、任意 channel 和通用命令执行。主进程校验发送窗口、主框架、来源、协议版本、负载大小、结构和句柄归属，再路由至 worker。worker 同样验证消息。令牌、认证头和完整环境变量不进入渲染进程。

| 请求 | 关键输入 | 成功语义 |
| --- | --- | --- |
| sessions.list / open | 目录句柄、会话候选 ID | 选择已登记的会话，返回快照和事件游标 |
| sessions.navigate / fork / clone | 会话句柄、预期活动节点、目标节点 | 返回当前句柄、新一代标识及可恢复的草稿 |
| runs.submit | 文本、附件句柄、prompt / steer / followUp | 返回已受理的请求 ID，后续由事件确认排队、扩展接管、开始或失败 |
| runs.abort | 会话句柄、运行 ID | 取消指定运行，等待 Pi 确认停止 |
| approvals.resolve / questions.answer | 交互 ID、运行 ID、决定或回答 | 单次消费，过期、重复或跨会话响应被拒绝 |
| workspace.read / save | 工作区句柄、相对路径、保存时的预期版本 | 返回文件和版本，冲突时保留草稿 |
| reviews.open | 会话、轮次、比较范围 | 返回本轮快照或明确标记的工作区比较 |
| sessions.sync | 会话句柄、已应用的代次与序号 | 补齐缺口或返回完整快照 |

请求和流事件分开。以下是内部消息示例，页面只能调用对应的命名方法。

```json
{"v":1,"requestId":"q7","op":"runs.submit","session":"s1","epoch":3,"body":{"mode":"prompt","text":"检查缓存测试"}}
{"v":1,"requestId":"q7","ok":true,"result":{"accepted":true}}
{"v":1,"session":"s1","epoch":3,"seq":41,"requestId":"q7","runId":"r8","type":"run.started","body":{}}
{"v":1,"session":"s1","epoch":3,"seq":42,"runId":"r8","type":"message.delta","body":{"messageId":"m9","text":"检查中"}}
```

- `session` 是桌面端不透明句柄。会话对象替换或 worker 重启时主进程递增 `epoch`。每代独立维护递增 `seq`。旧代事件和重复序号直接丢弃。先登记订阅并缓存事件，再取快照，只应用游标之后的事件。
- 同一代中用 `requestId` 去重，保留有界的处理结果和事件缓冲。只合并相邻文本增量，在编号前完成。审批、工具结束和错误不可合并。缓冲不足则重建快照，包含正在生成的文本、队列、待处理交互和最新序号。崩溃后不自动重发有副作用的请求。
- 每个会话串行校验状态变更。提交时立即登记占用，异步跟踪 prompt，禁止持锁等待整轮结束，否则审批和取消无法送达。正常错误包括 STALE_SESSION、BUSY、EXTERNAL_CHANGE、STALE_APPROVAL、FILE_CONFLICT、WORKER_EXITED。界面按错误码提供恢复动作，原始堆栈留在脱敏诊断中。

## 4. Pi SDK 接入与 CLI 共享

以 `@earendil-works/pi-coding-agent@1.12.0` 为验证基线，要求 Node ≥ 22.19.0。产品直接调用 SDK。下文验证使用 CLI 的 RPC 模式模拟另一端，产品无需再启动一份 CLI。

1. 用 Pi 的 `getAgentDir()` 取得资源位置。会话目录按显式覆盖、`PI_CODING_AGENT_SESSION_DIR`、Pi 设置、SDK 默认值依次解析。使用 `SessionManager.list/listAll/open/create`，路径以主进程登记结果为准。恢复时先确定目标 cwd，检查目录存在和授权，随后加载该目录的资源。
2. 用 `createAgentSessionRuntime` 持有活动对象。工厂以 `createAgentSessionServices` 和 `createAgentSessionFromServices` 构建会话。通过 `resourceLoaderReloadOptions.resolveProjectTrust` 结合 Pi 的信任记录与用户决定，未获信任前不启用项目扩展。切换 cwd 时重新解析。
3. 显式装配 CLI 内置的 `createCodemodeExtension`、`createToolSearchExtension` 和 `createMcpExtension`，遵循 Pi 的启用配置。通过 `session.bindExtensions()` 绑定桌面问答和确认入口。需要 TUI 的扩展展示兼容性提示，不能静默同意。MCP 连接状态单独呈现。
4. 在首次创建和每次替换后订阅 `session.subscribe()`。用 `setBeforeSessionInvalidate` 清理旧监听和待决请求，用 `setRebindSession` 重绑。替换可能在旧对象释放后失败，失败时重新打开原文件，不能假设原对象可继续使用。
5. `prompt()`、`steer()`、`followUp()`、`abort()`、`waitForIdle()` 直接沿用 SDK 语义。跟踪 `queue_update`、`message_update`、工具、压缩与重试事件。`agent_end` 结束一次底层运行，仍可能重试或继续排队工作。以 `agent_settled` 判断已无自动后续工作。它与用户点击的侧栏 Settle 完全独立。

| 桌面操作 | Pi 调用 | 需保持的语义 |
| --- | --- | --- |
| 查看旧分支 | `session.navigateTree(entryId)` | 同一文件，选择用户消息时读取 editorText，尊重取消结果 |
| 从用户消息派生 | `runtime.fork(entryId, { position: "before" })` | 独立会话，选中消息文本从 selectedText 恢复 |
| 复制当前分支 | `runtime.fork(leafId, { position: "at" })` | 包含活动叶节点。空会话禁用。新分支不继承提升权限 |
| 重命名 | `session.setSessionName(name)` | 名称由 Pi 保存，CLI 可见 |

派生或复制成功后为新身份登记独立句柄，原身份保留在列表，重新选择时按原文件恢复。所有操作均处理 cancelled、无效节点和目录不存在。恢复历史依据 Pi 的树和条目，模型上下文可能经过压缩，不等于完整聊天记录。

### 两端交替写入

同一桌面实例只接受一个写入者。打开、重新聚焦和提交前比较文件标识、长度、修改时间及末条 entry ID。监听文件变化只作提示。发现外部变化时停止新的写入，保留草稿，重新加载并让用户确认活动分支。运行中发现异常时取消未开始的动作，提示核对既有副作用。

这些检查无法消除「检查完成到实际写入」之间的竞态。没有双方共同遵守的锁时，首版只承诺交替续聊。桌面端不直接改写、拼接或清理 Pi JSONL。

## 5. 权限边界与数据归属

**工具开始事件只表示进入预检。** Pi 的 `tool_execution_start` 早于可拦截的 `tool_call`。时间线先显示准备中，批准后才允许执行。以 `toolCallId` 和 `parentToolCallId` 关联并行、嵌套调用，以 `tool_execution_end` 汇总成功、阻止或失败。

- 按[四种模式](2026-12-31-pi-desktop-workbench.md#权限与自动审查)执行。Auto 独立审查器只接收最少的脱敏上下文，禁止调用执行工具。拒绝、超时或结果无效时不运行。业务问题始终交给用户。
- 审批绑定会话、代次、运行、工具调用、最终参数、目标目录和策略版本。Pi 的其他处理器可修改输入。受控工具须在最终执行边界重新校验，用不可变参数副本执行，变化后重新审批。仅靠早期钩子不能保证只读。
- 第三方扩展是可执行代码，可能直接访问文件和网络。只读模式仅加载经过验证的读取工具，排除可绕开的扩展、命令和 MCP 写能力。无法约束的操作禁用并说明原因。OS 级隔离和第三方扩展兼容性分别验收。完全访问也保留项目受信检查。
- 文件服务拒绝越界路径，解析符号链接、Windows junction 和新文件的真实父目录。用户终端输入与 Agent 的工具执行分开授权。保存前校验原版本，冲突时给出重新加载和比较入口。

| 数据 | 权威来源和寿命 |
| --- | --- |
| 会话树、模型、认证、扩展、项目受信 | Pi 原生文件及 SDK，认证留在运行时 |
| 排序、置顶、Settled、布局 | 应用 userData 下的版本化偏好文件。主进程单写、原子替换。按 Pi 配置范围、会话 ID 关联 |
| 草稿与交互 | 首版草稿按会话暂存在主进程内存，切换会话和窗口重载时保留，应用退出后清除。待审批只在当前代有效，重启后失效 |
| 文件和变更 | 工作区磁盘与 Git。按轮次保存受控写操作的前后快照，首版只做有界内存缓存。快照缺失、外部命令或并行写入导致归属不明时明确显示「工作区变更」，不归为某轮成果 |

## 6. 迁移顺序与通过条件

| 阶段 | 改动 | 通过条件 |
| --- | --- | --- |
| M1 会话互通 | 建正式工作区和 contracts，接入只读目录查询、打开与恢复。保留原型数据源用于回归 | Windows 安装包可打开临时 CLI 会话，显示活动分支。无模型凭据也能浏览。关闭后无遗留进程 |
| M2 一轮真实对话 | 将原型 main.tsx 和 session.ts 的模拟计时器替换为事件归并，接入取消、排队、派生与复制。先用无写入工具集 | 一次真实请求可中止，窗口重载不重复提交。CLI 恢复后顺序一致。A、B 两个会话切换不串流 |
| M3 可控工具 | 接入工具预检、人工审批、扩展问答、项目受信与 Auto。移除原型 permissions.ts 的演示判定 | 拒绝、超时、审批后改参、旧代响应、嵌套调用均不能越权。未验证的 Auto 保持不可用 |
| M4 文件与审查 | 迁移 Timeline、WorkLog、ToolCards、Review、Console 和侧栏偏好，补齐文件快照及真实终端 | 支持从工具行到 Diff、行评进入草稿、保存冲突、非 Git 项目、Windows 路径和中文目录。无可用快照时明确降级 |

每阶段保留独立原型作交互对照。生产入口切换前复核签名、打包、升级、回滚和依赖许可。旧版构建使用备份分支，用户数据保持原状。

## 7. 验证记录与资料

2027-01-01 在 Linux、Node 24.22.3、Pi SDK 和同包 CLI 1.12.0 下，使用独立临时 HOME、agentDir 和工作目录进行离线验证。写入两组样例消息，无模型密钥，不加载用户扩展。

- 首条用户消息写入后创建会话文件。CLI 读取 SDK 创建的四条消息，改名后 SDK 重新打开可见，旧实例仍保留旧名称。
- 树导航能取回用户草稿并回到原分支。非法派生目标被拒绝。派生、重新打开和复制后重绑成功，CLI 可读取 SDK 复制出的会话。
- 两个管理器先打开同一文件，再分别追加名称条目。两个条目的 parentId 指向同一旧节点，形成同级分支。该实验没有模拟同时写字节或证明跨进程互斥。
- 尚未验证 Windows 打包、Electron 子进程、真实模型流式输出、第三方扩展、系统沙箱和独立 Auto 审查。示例协议与目录为本次设计提案。

查阅 [Pi SDK](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/sdk.md)、[会话格式](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/session-format.md)、[工具事件](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md#tool-call-events)、[Electron 进程接口](https://www.electronjs.org/docs/latest/api/utility-process)及[安全建议](https://www.electronjs.org/docs/latest/tutorial/security)。版本差异以锁定的 npm 包内声明、源码和复现实验为准。
