plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The whole game lives in /web (index.html, dist/app.js, assets/...). It is packaged straight into the APK as its assets,
// so the WebView finds it at https://appassets.androidplatform.net/assets/index.html (see MainActivity).
val webDir = rootProject.file("../web")

android {
    namespace = "com.hollowwatch.game"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.hollowwatch.game"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "0.5.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildTypes { release { isMinifyEnabled = false } }
    sourceSets.getByName("main").assets.srcDir(webDir)    // an existing folder at configuration time: no generated copy, no task wiring
}

dependencies {
    implementation("androidx.webkit:webkit:1.11.0")
}

// Without the game files AGP would still produce a "successful" APK that shows a black screen. Fail loudly instead.
val verifyWebAssets by tasks.registering {
    doLast {
        val required = listOf("index.html", "dist/app.js", "assets/audio/hunt_loop.wav")
        val missing = required.filter { !File(webDir, it).isFile }
        if (missing.isNotEmpty()) {
            throw GradleException("Game files missing in ${webDir.absolutePath}: $missing. Is the web/ folder (incl. web/dist/app.js) committed and checked out? Run `npm run build`.")
        }
    }
}
tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(verifyWebAssets) }
