plugins {
    alias(libs.plugins.kotlin.multiplatform) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.plugin.serialization) apply false
    alias(libs.plugins.compose) apply false
    alias(libs.plugins.kotlin.plugin.compose) apply false
    alias(libs.plugins.sqldelight) apply false
}

group = "com.agent"
version = "0.1.0"

allprojects {
    repositories {
        mavenCentral()
        google()
    }
}
