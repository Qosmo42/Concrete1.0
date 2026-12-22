import java.io.FileInputStream
import java.util.Properties
import org.gradle.api.provider.ValueSource
import org.gradle.api.provider.ValueSourceParameters
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
  alias(libs.plugins.detekt)
}

val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
  if (keystorePropsFile.exists()) {
    FileInputStream(keystorePropsFile).use { load(it) }
  }
}

val configPropsFile = rootProject.file("config.properties")
val configProps = Properties().apply {
  if (configPropsFile.exists()) {
    FileInputStream(configPropsFile).use { load(it) }
  }
}
fun appConfig(key: String, fallback: String): String =
  configProps.getProperty(key)?.trim() ?: fallback

abstract class GitLabelValueSource : ValueSource<String, ValueSourceParameters.None> {
  override fun obtain(): String {
    return try {
      val branch = ProcessBuilder("git", "rev-parse", "--abbrev-ref", "HEAD")
        .start()
        .inputStream
        .bufferedReader()
        .readText()
        .trim()
      val hash = ProcessBuilder("git", "rev-parse", "--short", "HEAD")
        .start()
        .inputStream
        .bufferedReader()
        .readText()
        .trim()
      if (hash.isEmpty()) return "dev"
      val dirty = ProcessBuilder("git", "status", "--porcelain")
        .start()
        .inputStream
        .bufferedReader()
        .readText()
        .trim()
      val safeBranch = branch.replace('/', '-')
      val parts = listOf(safeBranch, hash).filter { it.isNotEmpty() && it != "HEAD" }
      if (dirty.isNotEmpty()) "${parts.joinToString("-")}-dirty" else parts.joinToString("-")
    } catch (_: Exception) {
      "dev"
    }
  }
}

val versionPropsFile = rootProject.file("version.properties")
val versionProps = Properties().apply {
  if (versionPropsFile.exists()) {
    FileInputStream(versionPropsFile).use { load(it) }
  }
}
val baseVersionName = versionProps.getProperty("versionName", "1.0.0").trim()
val versionParts = if (Regex("""\d+\.\d+\.\d+""").matches(baseVersionName)) {
  baseVersionName.split('.').map { it.toInt() }
} else {
  listOf(1, 0, 0)
}
val baseVersionCode = versionParts[0] * 1_000_000 + versionParts[1] * 1_000 + versionParts[2]
val buildLabel = providers.of(GitLabelValueSource::class.java) {}.get()

android {
  namespace = "com.shxzhy.cast"
  compileSdk = 37

  defaultConfig {
    applicationId = "com.shxzhy.cast"
    minSdk = 26
    targetSdk = 37
    versionCode = baseVersionCode
    versionName = "$baseVersionName-$buildLabel"
  }

  signingConfigs {
    if (keystorePropsFile.exists()) {
      create("shxzhy") {
        storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
        storePassword = keystoreProps.getProperty("storePassword")
        keyAlias = keystoreProps.getProperty("keyAlias", "shxzhy")
        keyPassword = keystoreProps.getProperty("keyPassword")
      }
    }
  }

  buildTypes {
    release {
      versionNameSuffix = "-release"
      isMinifyEnabled = true
      isShrinkResources = true
      if (keystorePropsFile.exists()) {
        signingConfig = signingConfigs.getByName("shxzhy")
      }
      proguardFiles(
        getDefaultProguardFile("proguard-android-optimize.txt"),
        "proguard-rules.pro",
      )
      buildConfigField(
        "String",
        "SERVER_URL",
        "\"${appConfig("release.serverUrl", "https://cast.example.edu.cn")}\"",
      )
    }

    debug {
      versionNameSuffix = "-debug"
      applicationIdSuffix = ".debug"
      if (keystorePropsFile.exists()) {
        signingConfig = signingConfigs.getByName("shxzhy")
      }
      buildConfigField(
        "String",
        "SERVER_URL",
        "\"${appConfig("debug.serverUrl", "http://10.0.2.2:3005")}\"",
      )
    }

    create("canary") {
      initWith(getByName("debug"))
      isDebuggable = true
      applicationIdSuffix = ""
      versionNameSuffix = "-canary"
      if (keystorePropsFile.exists()) {
        signingConfig = signingConfigs.getByName("shxzhy")
      }
      buildConfigField(
        "String",
        "SERVER_URL",
        "\"${appConfig("release.serverUrl", "https://cast.example.edu.cn")}\"",
      )
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    buildConfig = true
    compose = true
    aidl = false
    shaders = false
  }

  lint {
    abortOnError = true
    warningsAsErrors = false
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

kotlin {
  compilerOptions {
    jvmTarget.set(JvmTarget.JVM_17)
  }
}

detekt {
  buildUponDefaultConfig = true
  config.setFrom("$rootDir/detekt.yml")
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)

  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)
  implementation(libs.androidx.activity.compose)

  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation(libs.androidx.compose.material.icons)
  debugImplementation(libs.androidx.compose.ui.tooling)

  implementation(libs.kotlinx.coroutines.android)
  implementation(libs.kotlinx.serialization.json)
  implementation(libs.webrtc.android)
  implementation(libs.okhttp)

  implementation(libs.androidx.camera.camera2)
  implementation(libs.androidx.camera.lifecycle)
  implementation(libs.androidx.camera.view)
  implementation(libs.zxing.core)

  detektPlugins(libs.detekt.rules.ktlint.wrapper)
}
