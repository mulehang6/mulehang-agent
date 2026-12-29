package com.agent.shared.agent.resource

import com.agent.shared.settings.model.McpServerSettings
import com.agent.shared.settings.model.append
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path

/**
 * Pi 语义资源加载器。
 *
 * 此类只发现和解析本地声明，不执行第三方扩展代码，也不在重载时自行拉取 Git。调用方将返回
 * 的 [AgentResourceSnapshot] 固定到一轮 Agent 请求，后续手动 reload 才会创建新版本。
 */
class AgentResourceLoader {
    /** 按给定版本加载一次不可变资源快照。 */
    fun load(
        request: AgentResourceLoadRequest,
        version: Long,
    ): AgentResourceSnapshot {
        val diagnostics = mutableListOf<AgentResourceDiagnostic>()
        val packageResources = discoverExtensionPackages(
            installedPackages = trustedPackages(request, diagnostics),
            diagnostics = diagnostics,
        )
        val skills = discoverSkillResources(
            roots = buildSkillRoots(request, packageResources, diagnostics),
            diagnostics = diagnostics,
        )
        val commands = discoverPromptCommands(
            roots = buildPromptRoots(request, packageResources, diagnostics),
            skills = skills,
            diagnostics = diagnostics,
        )
        val mcpServers = mergeMcpServers(
            packageResources.mcpServers + directMcpDeclarations(request, diagnostics),
            diagnostics,
        )
        return AgentResourceSnapshot(
            version = version,
            projectTrusted = request.projectTrusted,
            workspacePath = request.workspacePath?.normalizedExistingOrAbsolute(),
            contextDocuments = discoverAgentInstructionResources(request, diagnostics),
            skills = skills,
            commands = commands,
            packages = packageResources.packages,
            mcpServers = mcpServers,
            diagnostics = diagnostics.toList(),
            hookSettings = request.userHookSettings.append(packageResources.hookSettings),
        )
    }

    /** 项目包与项目 Skills 一样必须先获用户信任；未信任时保留可见诊断但绝不读取其声明。 */
    private fun trustedPackages(
        request: AgentResourceLoadRequest,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<InstalledAgentExtensionPackage> = request.packages.filter { extensionPackage ->
        val projectPackage = extensionPackage.origin == AgentResourceOrigin.PROJECT_CONFIGURATION
        val allowed = !projectPackage || request.projectTrusted
        if (!allowed) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.INFO,
                message = "项目尚未信任，跳过扩展包。",
                path = extensionPackage.root,
            )
        }
        allowed
    }

    /** 以 Kilo 的低优先级先加载、后续来源覆盖同名 Skill 的顺序组合根目录。 */
    private fun buildSkillRoots(
        request: AgentResourceLoadRequest,
        packages: DiscoveredExtensionPackageResources,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<SkillSearchRoot> = buildList {
        val workspace = request.workspacePath?.normalizedExistingOrAbsolute()
        // Kilo 先装载扩展包与用户级目录，再由项目目录覆盖同名 Skill。
        addAll(packages.skillRoots)
        add(
            SkillSearchRoot(
                path = request.userHome.resolve(".agents/skills"),
                origin = AgentResourceOrigin.USER_AUTO_DISCOVERY,
                agentsCompatibilityRoot = true,
            ),
        )
        add(SkillSearchRoot(request.userHome.resolve(".mulehang/skills"), AgentResourceOrigin.USER_AUTO_DISCOVERY))
        request.userSkillDirectories.asReversed().forEach { directory ->
            add(SkillSearchRoot(directory, AgentResourceOrigin.USER_CONFIGURATION))
        }
        if (request.projectTrusted && workspace != null) {
            // 从 Git 根向工作目录扫描，让最近目录成为最后一个覆盖项。
            agentInstructionDirectories(workspace).forEach { directory ->
                add(
                    SkillSearchRoot(
                        path = directory.resolve(".agents/skills"),
                        origin = AgentResourceOrigin.PROJECT_AUTO_DISCOVERY,
                        agentsCompatibilityRoot = true,
                    ),
                )
            }
            add(SkillSearchRoot(workspace.resolve(".mulehang/skills"), AgentResourceOrigin.PROJECT_AUTO_DISCOVERY))
            request.projectSkillDirectories.asReversed().forEach { directory ->
                add(SkillSearchRoot(directory, AgentResourceOrigin.PROJECT_CONFIGURATION))
            }
        } else if (workspace != null) {
            reportUntrustedProjectRoots(
                paths = listOf(workspace.resolve(".mulehang/skills")) +
                        agentInstructionDirectories(workspace).map { it.resolve(".agents/skills") },
                resourceLabel = "Skill",
                diagnostics = diagnostics,
            )
        }
    }.distinctBy { root -> "${root.origin}:${root.path.normalizedIdentity()}" }

    /** 项目与用户 `.mulehang/prompts` 采用与 Skill 一致的优先级，.agents 不额外定义 prompts。 */
    private fun buildPromptRoots(
        request: AgentResourceLoadRequest,
        packages: DiscoveredExtensionPackageResources,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<PromptSearchRoot> = buildList {
        val workspace = request.workspacePath?.normalizedExistingOrAbsolute()
        if (request.projectTrusted && workspace != null) {
            request.projectPromptDirectories.forEach { directory ->
                add(PromptSearchRoot(directory, AgentResourceOrigin.PROJECT_CONFIGURATION))
            }
            add(PromptSearchRoot(workspace.resolve(".mulehang/prompts"), AgentResourceOrigin.PROJECT_AUTO_DISCOVERY))
        } else if (workspace != null) {
            reportUntrustedProjectRoots(
                paths = listOf(workspace.resolve(".mulehang/prompts")),
                resourceLabel = "prompt",
                diagnostics = diagnostics,
            )
        }
        request.userPromptDirectories.forEach { directory ->
            add(PromptSearchRoot(directory, AgentResourceOrigin.USER_CONFIGURATION))
        }
        add(PromptSearchRoot(request.userHome.resolve(".mulehang/prompts"), AgentResourceOrigin.USER_AUTO_DISCOVERY))
        addAll(packages.promptRoots)
    }.distinctBy { root -> "${root.origin}:${root.path.normalizedIdentity()}" }

    /** 对存在但未信任的项目根给出一次可见诊断，避免用户误认为资源没有被发现。 */
    private fun reportUntrustedProjectRoots(
        paths: List<Path>,
        resourceLabel: String,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ) {
        paths.filter(Files::isDirectory).distinctBy(Path::normalizedIdentity).forEach { path ->
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.INFO,
                message = "项目尚未信任，跳过 $resourceLabel 目录。",
                path = path,
            )
        }
    }

    /**
     * 把设置页直接声明的 MCP 服务转为与包声明相同的合并输入；项目级记录必须先通过信任门槛。
     */
    private fun directMcpDeclarations(
        request: AgentResourceLoadRequest,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<DeclaredMcpServer> = buildList {
        addAll(
            request.userMcpServers.toDeclaredMcpServers(
                origin = AgentResourceOrigin.USER_CONFIGURATION,
                source = request.userHome.resolve(".mulehang/settings.json"),
                diagnostics = diagnostics,
            ),
        )
        val workspace = request.workspacePath?.normalizedExistingOrAbsolute()
        if (request.projectTrusted && workspace != null) {
            addAll(
                request.projectMcpServers.toDeclaredMcpServers(
                    origin = AgentResourceOrigin.PROJECT_CONFIGURATION,
                    source = workspace.resolve(".mulehang/settings.json"),
                    diagnostics = diagnostics,
                ),
            )
        } else if (request.projectMcpServers.any(McpServerSettings::enabled)) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.INFO,
                message = "项目尚未信任，跳过直接 MCP 服务配置。",
                path = workspace,
            )
        }
    }

    /** 将启用的 GUI MCP 记录转为可与包声明按同一规则合并的部分声明。 */
    private fun List<McpServerSettings>.toDeclaredMcpServers(
        origin: AgentResourceOrigin,
        source: Path,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<DeclaredMcpServer> = mapNotNull { setting ->
        if (!setting.enabled) return@mapNotNull null
        val id = setting.id.trim()
        if (id.isBlank()) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "直接 MCP 服务缺少 id，已跳过。",
                path = source,
            )
            return@mapNotNull null
        }
        DeclaredMcpServer(
            id = id,
            transport = setting.transport.toAgentMcpTransport(),
            command = setting.command.map(String::trim).filter(String::isNotBlank),
            url = setting.url?.trim()?.takeIf(String::isNotBlank),
            environment = setting.environment,
            headers = setting.headers,
            packageId = DIRECT_SETTINGS_MCP_PACKAGE_ID,
            origin = origin,
            source = source,
        )
    }

    /** 按 Kilo 规则合并同名 MCP 声明，并在合并完成后验证可连接性。 */
    private fun mergeMcpServers(
        servers: List<DeclaredMcpServer>,
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): List<AgentMcpServerResource> {
        val result = linkedMapOf<String, DeclaredMcpServer>()
        servers.forEach { server ->
            val existing = result[server.id]
            if (existing != null) {
                diagnostics += AgentResourceDiagnostic(
                    severity = AgentResourceDiagnosticSeverity.INFO,
                    message = "MCP 服务 '${server.id}' 与包 '${existing.packageId}' 同名，已按 Kilo 规则合并。",
                    path = server.source,
                )
            }
            result[server.id] = if (existing == null) server else mergeMcpDeclaration(existing, server)
        }
        return result.values.mapNotNull { declaration -> declaration.toMcpServerResource(diagnostics) }
    }

    /** 同传输保留未声明字段；传输变化时丢弃旧连接字段，避免跨协议继承无效配置。 */
    private fun mergeMcpDeclaration(
        current: DeclaredMcpServer,
        override: DeclaredMcpServer,
    ): DeclaredMcpServer {
        val transportChanged = current.transport != null &&
                override.transport != null &&
                current.transport != override.transport
        if (transportChanged) return override
        return current.copy(
            transport = override.transport ?: current.transport,
            command = override.command ?: current.command,
            url = override.url ?: current.url,
            environment = when (val overrideEnvironment = override.environment) {
                null -> current.environment
                else -> current.environment.orEmpty() + overrideEnvironment
            },
            headers = when (val overrideHeaders = override.headers) {
                null -> current.headers
                else -> mergeHttpHeaders(current.headers.orEmpty(), overrideHeaders)
            },
            packageId = override.packageId,
            origin = override.origin,
            source = override.source,
        )
    }

    /** 将合并后的部分声明校验为运行时可以连接的 MCP 服务。 */
    private fun DeclaredMcpServer.toMcpServerResource(
        diagnostics: MutableList<AgentResourceDiagnostic>,
    ): AgentMcpServerResource? {
        val resolvedTransport = transport
        if (resolvedTransport == null) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "MCP '$id' 缺少 transport，已跳过。",
                path = source,
            )
            return null
        }
        if (resolvedTransport == AgentMcpTransport.STDIO && command.isNullOrEmpty()) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "stdio MCP '$id' 缺少 command，已跳过。",
                path = source,
            )
            return null
        }
        if (resolvedTransport != AgentMcpTransport.STDIO && !isSupportedMcpUrl(url)) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "HTTP MCP '$id' 缺少有效的 http(s) url，已跳过。",
                path = source,
            )
            return null
        }
        if (resolvedTransport == AgentMcpTransport.STDIO && !headers.isNullOrEmpty()) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "stdio MCP '$id' 不支持 headers，已跳过。",
                path = source,
            )
            return null
        }
        if (resolvedTransport != AgentMcpTransport.STDIO && !environment.isNullOrEmpty()) {
            diagnostics += AgentResourceDiagnostic(
                severity = AgentResourceDiagnosticSeverity.WARNING,
                message = "远程 MCP '$id' 不支持 env，已跳过。",
                path = source,
            )
            return null
        }
        return AgentMcpServerResource(
            id = id,
            transport = resolvedTransport,
            command = command.orEmpty(),
            url = url,
            environment = environment.orEmpty(),
            headers = headers.orEmpty(),
            packageId = packageId,
            origin = origin,
        )
    }

    /** 按 HTTP 的大小写不敏感规则应用覆盖 Header，避免生成重复认证 Header。 */
    private fun mergeHttpHeaders(
        current: Map<String, String>,
        override: Map<String, String>,
    ): Map<String, String> {
        val merged = LinkedHashMap(current)
        override.forEach { (name, value) ->
            merged.keys.filter { existing -> existing.equals(name, ignoreCase = true) }
                .toList()
                .forEach(merged::remove)
            merged[name] = value
        }
        return merged
    }

    /** 仅接受不含内嵌凭据的绝对 http(s) 地址。 */
    private fun isSupportedMcpUrl(value: String?): Boolean = runCatching {
        val uri = URI(value?.trim().orEmpty())
        uri.isAbsolute && uri.scheme.lowercase() in setOf("http", "https") &&
                !uri.host.isNullOrBlank() && uri.userInfo == null
    }.getOrDefault(false)
}

/** 保持设置模型与资源模型的三种 MCP 传输一一对应。 */
private fun com.agent.shared.settings.model.McpServerTransport.toAgentMcpTransport(): AgentMcpTransport = when (this) {
    com.agent.shared.settings.model.McpServerTransport.STDIO -> AgentMcpTransport.STDIO
    com.agent.shared.settings.model.McpServerTransport.SSE -> AgentMcpTransport.SSE
    com.agent.shared.settings.model.McpServerTransport.STREAMABLE_HTTP -> AgentMcpTransport.STREAMABLE_HTTP
}

private const val DIRECT_SETTINGS_MCP_PACKAGE_ID = "settings"
