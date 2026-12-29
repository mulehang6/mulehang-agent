package com.agent.app.chat.state

import java.io.IOException
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.util.TreeSet

/** `@` 浏览器中的一个工作区内文件候选。 */
internal data class WorkspaceFileReference(
    val absolutePath: String,
    val relativePath: String,
)

/** 目录入口即剪枝，扫描过程中只保留排序最靠前的候选，取消旧查询时立即终止。 */
internal fun discoverWorkspaceFileReferences(
    workspacePath: String,
    query: String,
    maxResults: Int = MAX_WORKSPACE_REFERENCE_RESULTS,
    cancelled: () -> Boolean = { false },
): List<WorkspaceFileReference> {
    if (workspacePath.isBlank() || maxResults <= 0) return emptyList()
    val root = runCatching { Path.of(workspacePath).toRealPath() }.getOrNull() ?: return emptyList()
    if (!Files.isDirectory(root)) return emptyList()
    val pattern = query.trim().replace('\\', '/')
    val matches = TreeSet(
        compareBy(String.CASE_INSENSITIVE_ORDER, WorkspaceFileReference::relativePath)
            .thenBy(WorkspaceFileReference::relativePath),
    )
    val visitor = object : SimpleFileVisitor<Path>() {
        override fun preVisitDirectory(dir: Path, attrs: BasicFileAttributes): FileVisitResult = when {
            cancelled() -> FileVisitResult.TERMINATE
            dir != root && dir.fileName.toString() in IGNORED_REFERENCE_DIRECTORY_NAMES -> FileVisitResult.SKIP_SUBTREE
            else -> FileVisitResult.CONTINUE
        }

        override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
            if (cancelled()) return FileVisitResult.TERMINATE
            if (!attrs.isRegularFile && !attrs.isSymbolicLink) return FileVisitResult.CONTINUE
            val relative = root.relativize(file).toString().replace('\\', '/')
            if (!attrs.isSymbolicLink && !relative.contains(pattern, ignoreCase = true)) return FileVisitResult.CONTINUE
            // 真实路径校验阻止目录外链接及指向忽略目录的别名。插入时仍会重新校验。
            val real = runCatching { file.toRealPath() }.getOrNull() ?: return FileVisitResult.CONTINUE
            if (!real.startsWith(root) || !Files.isRegularFile(real)) return FileVisitResult.CONTINUE
            val path = root.relativize(real)
            if (path.any { it.toString() in IGNORED_REFERENCE_DIRECTORY_NAMES }) return FileVisitResult.CONTINUE
            val name = path.toString().replace('\\', '/')
            if (name.contains(pattern, ignoreCase = true)) {
                matches.add(WorkspaceFileReference(real.toString(), name))
                if (matches.size > maxResults) matches.pollLast()
            }
            return FileVisitResult.CONTINUE
        }

        override fun visitFileFailed(file: Path, exc: IOException): FileVisitResult =
            if (cancelled()) FileVisitResult.TERMINATE else FileVisitResult.CONTINUE
    }
    try {
        Files.walkFileTree(root, visitor)
    } catch (_: IOException) {
        // 一个目录在扫描中消失时保留已校验的其他结果。
    }
    return if (cancelled()) emptyList() else matches.toList()
}

private const val MAX_WORKSPACE_REFERENCE_RESULTS = 200
private val IGNORED_REFERENCE_DIRECTORY_NAMES = setOf(".git", "node_modules", "build", "out", "dist", ".gradle", ".kotlin")
