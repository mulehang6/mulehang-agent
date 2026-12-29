plugins {
    kotlin("multiplatform")
    kotlin("plugin.serialization")
    id("app.cash.sqldelight")
}

kotlin {
    jvmToolchain(25)
    jvm()

    sourceSets {
        commonMain.dependencies {
            implementation(libs.kotlin.logging)
            implementation(libs.kotlinx.coroutines.core)
            implementation(libs.kotlinx.serialization.json)
            implementation(libs.koog.agents)
            implementation(libs.sqldelight.runtime)
            implementation(libs.coroutines.extensions)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
            implementation(libs.kotlinx.coroutines.test)
        }
        jvmMain.dependencies {
            implementation(libs.agents.mcp)
            implementation(libs.slf4j.api)
            implementation(libs.logback.classic)
            implementation(libs.ktor.client.java)
            implementation(libs.sqlite.driver)
        }
    }
}

sqldelight {
    databases {
        create("MulehangDatabase") {
            packageName.set("com.agent.shared.persistence.db")
            dialect(libs.sqldelight.dialect.get().toString())
            schemaOutputDirectory.set(file("src/commonMain/sqldelight/databases"))
            verifyMigrations.set(true)
        }
    }
}
