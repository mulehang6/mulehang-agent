import com.agent.build.env.DotEnv
import org.jetbrains.compose.desktop.application.dsl.TargetFormat
import org.gradle.api.file.RelativePath
import org.gradle.api.attributes.Usage
import org.gradle.api.tasks.Copy
import org.gradle.api.tasks.Sync
import org.gradle.jvm.tasks.Jar

val mermaidVersion = libs.versions.mermaid.get()

val jcefHome = file(
    providers.gradleProperty("jcefHome").orNull
        ?: providers.environmentVariable("JCEF_HOME").orNull
        ?: DotEnv.readValue(rootProject.layout.projectDirectory.file(".env").asFile, "JCEF_HOME")
        ?: providers.systemProperty("java.home").get(),
)
val jcefJmod = jcefHome.resolve("jmods/jcef.jmod")
val jcefHelper = jcefHome.resolve("bin/jcef_helper.exe")
val isWindowsHost = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)

val jcefRuntimeHint =
    "Point -PjcefHome=... or the JCEF_HOME env var at a JetBrains Runtime with JCEF."
check(jcefJmod.isFile) {
    "The configured JCEF runtime does not contain ${jcefJmod.path}. $jcefRuntimeHint"
}
if (isWindowsHost) {
    check(jcefHelper.isFile) {
        "The configured JCEF runtime does not contain ${jcefHelper.path}. $jcefRuntimeHint"
    }
}

val mermaidWebJar = configurations.create("mermaidWebJar") {
    isTransitive = false
}
dependencies.add(mermaidWebJar.name, libs.mermaid)
val mermaidWebJarContents = zipTree(mermaidWebJar.elements.map { it.single().asFile })
val jcefApiJar = tasks.register<Jar>("jcefApiJar") {
    description = "Extracts the JCEF API classes from the configured JetBrains Runtime."
    archiveFileName.set("mulehang-jcef-api.jar")
    destinationDirectory.set(layout.buildDirectory.dir("generated/jcef-api"))
    from(zipTree(jcefJmod)) {
        include("classes/**")
        exclude("classes/module-info.class")
        exclude("classes/META-INF/MANIFEST.MF")
        eachFile {
            path = path.removePrefix("classes/")
        }
        includeEmptyDirs = false
    }
}
val diagramAppResourcesRoot = layout.buildDirectory.dir("generated/diagram-app-resources")
val diagramDevelopmentResourcesRoot = layout.buildDirectory.dir("generated/diagram-development-resources")
val prepareDiagramAppResources = tasks.register<Sync>("prepareDiagramAppResources") {
    description = "Packages the local diagram viewer and Mermaid runtime resources."
    from(layout.projectDirectory.dir("src/main/resources/diagram")) {
        into("windows/diagram")
    }
    // The worker uses the self-contained browser bundle. ESM chunks, typings and source maps
    // are unused and would otherwise also be copied to the development classpath.
    from(mermaidWebJarContents) {
        include("META-INF/resources/webjars/mermaid/$mermaidVersion/dist/mermaid.min.js")
        include("META-INF/resources/webjars/mermaid/$mermaidVersion/LICENSE")
        eachFile {
            val target = if (name == "LICENSE") "LICENSE-mermaid.txt" else name
            relativePath = RelativePath(true, "windows", "diagram", "mermaid", target)
        }
        includeEmptyDirs = false
    }
    into(diagramAppResourcesRoot)
}
val prepareDiagramDevelopmentResources = tasks.register<Sync>("prepareDiagramDevelopmentResources") {
    description = "Places the packaged offline diagram resources on the development classpath."
    dependsOn(prepareDiagramAppResources)
    from(diagramAppResourcesRoot.map { resourcesRoot -> resourcesRoot.dir("windows/diagram") }) {
        exclude("mermaid-worker.html")
        into("diagram")
    }
    into(diagramDevelopmentResourcesRoot)
}

plugins {
    kotlin("jvm")
    id("org.jetbrains.compose")
    id("org.jetbrains.kotlin.plugin.compose")
}

repositories {
    maven("https://packages.jetbrains.team/maven/p/ij/intellij-dependencies")
    maven("https://www.jetbrains.com/intellij-repository/releases")
}

dependencies {
    implementation(project(":shared"))
    implementation(compose.desktop.currentOs) {
        exclude(group = "org.jetbrains.compose.material", module = "material")
        exclude(group = "org.jetbrains.compose.material3", module = "material3")
    }
    implementation(libs.components.resources)
    implementation(libs.jewel.standalone)
    implementation(libs.jewel.int.ui.decorated.window)
    implementation(libs.jewel.markdown.core)
    implementation(libs.jewel.markdown.extensions.autolink)
    implementation(libs.jewel.markdown.extensions.gfm.strikethrough)
    implementation(libs.jewel.markdown.extensions.gfm.tables)
    implementation(libs.jewel.markdown.extensions.images)
    implementation(libs.jewel.markdown.int.ui.standalone.styling)
    implementation(libs.intellij.iconsApi)
    implementation(libs.intellij.iconsImpl)
    implementation(libs.intellij.icons)
    implementation(libs.jbr.api)
    implementation(libs.kotlinx.coroutines.swing)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.jediterm.core)
    implementation(libs.jediterm.ui)
    implementation(libs.pty4j)
    implementation(libs.jna.core)
    implementation(libs.jna.platform)
    implementation(libs.slf4j.api)
    implementation(libs.plantuml.mit)
    implementation(files(jcefApiJar))
    implementation(libs.coil.compose)
    implementation(libs.coil.network.ktor3)
    implementation(libs.jlatexmath)

    testImplementation(kotlin("test"))
    testImplementation(libs.kotlinx.coroutines.test)

    /*
     * Hot Reload publishes its own runtime only under a custom Usage. Normalizing that one
     * metadata variant lets the generated classpath consume it together with ordinary JVM jars.
     */
    components {
        withModule("org.jetbrains.compose.hot-reload:hot-reload-runtime-jvm") {
            withVariant("shadowRuntimeElements") {
                attributes {
                    attribute(
                        Usage.USAGE_ATTRIBUTE,
                        objects.named(Usage::class.java, "java-runtime"),
                    )
                }
            }
        }
    }
}

/*
 * Compose Hot Reload 1.1.1's Dev classpath is only meaningful for modules that publish a
 * Compose-specific variant. This application and :shared publish standard JVM runtime variants,
 * so resolve that generated classpath as a normal runtime classpath instead.
 */
afterEvaluate {
    configurations.named("composeHotReloadDevRuntimeClasspath") {
        attributes.attribute(
            Usage.USAGE_ATTRIBUTE,
            objects.named(Usage::class.java, "java-runtime"),
        )
    }
}

kotlin {
    jvmToolchain(25)
}

sourceSets.named("main") {
    resources.srcDir(diagramDevelopmentResourcesRoot)
}

tasks.test {
    useJUnitPlatform()
}

compose.desktop {
    application {
        mainClass = "com.agent.app.bootstrap.MainKt"
        javaHome = jcefHome.absolutePath
        jvmArgs += "--add-modules=jcef"
        jvmArgs += "--add-opens=java.desktop/sun.font=ALL-UNNAMED"

        nativeDistributions {
            targetFormats(TargetFormat.Exe, TargetFormat.Msi)
            packageName = "mulehang-agent"
            packageVersion = "0.1.0"
            modules("jcef")
            appResourcesRootDir.set(diagramAppResourcesRoot)
        }
    }
}

tasks.matching { task -> task.name.startsWith("prepareAppResources") }.configureEach {
    dependsOn(prepareDiagramAppResources)
}
tasks.named("processResources") {
    dependsOn(prepareDiagramDevelopmentResources)
}

/*
 * JLink keeps JCEF's native DLLs from the `jcef` module, but its Windows helper executable
 * lives outside the module image. Chromium subprocesses require that executable rather than
 * the main Java launcher, so copy it only after Compose has created the runtime image and
 * before it is assembled into a distributable.
 */
val copyJcefHelperToRuntime = if (isWindowsHost) {
    tasks.register<Copy>("copyJcefHelperToRuntime") {
        description = "Copies the JBR JCEF helper into the Compose runtime image."
        dependsOn("createRuntimeImage")
        from(jcefHelper)
        into(layout.buildDirectory.dir("compose/tmp/main/runtime/bin"))
    }
} else {
    null
}

copyJcefHelperToRuntime?.let { helperCopyTask ->
    tasks.matching {
        it.name == "createDistributable" ||
            it.name == "packageDistributionForCurrentOS" ||
            it.name.startsWith("package")
    }.configureEach {
        dependsOn(helperCopyTask)
    }
}
