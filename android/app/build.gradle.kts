plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val rafiyaBackendUrl = (project.findProperty("RAFIYA_BACKEND_URL") as String?)
    ?: "https://ais-pre-gdkaajrclclaw6762syqi7-217039108359.asia-southeast1.run.app"

android {
    namespace = "com.rafiya.agent"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.rafiya.agent"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "1.0.1"

        buildConfigField("String", "RAFIYA_BACKEND_URL", "\"$rafiyaBackendUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.material:material:1.12.0")
}
