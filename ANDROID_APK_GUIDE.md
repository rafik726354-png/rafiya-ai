# RAFIYA AI — Native Android & APK Build Guide

RAFIYA AI includes a complete **native Kotlin Android project** inside `/android/` alongside an **installable Android PWA** fallback.

## Option 1: Build the Native Kotlin Android APK (`/android/`)
The `/android/` module provides true OS-level Android features that are impossible in a browser PWA:
- `AssistantForegroundService`: Persistent notification with **Start / Pause / Stop** controls and `START_STICKY` state recovery (`AssistantStateStore.kt`).
- `RafiyaVoiceInteractionService` & `RafiyaVoiceInteractionSessionService`: Integrates with Android's Default Digital Assistant (`ACTION_ASSIST`).
- `RafiyaQuickSettingsTileService`: Adds a **RAFIYA AI** tile in Android's Quick Settings shade.
- `BatteryOptimizationHelper`: Direct Android battery-exemption settings prompt.
- Privacy-respecting runtime permission handling (`RECORD_AUDIO`, `POST_NOTIFICATIONS`) with **zero silent background audio capture**.

### Prerequisites (Local Workstation / CI Runner)
- **JDK 17** (`java` / `javac` 17)
- **Android SDK** Platform 35 (`compileSdk = 35`, `minSdk = 26`) + Build-Tools 35.0.0
- **Gradle Wrapper / Android Studio Ladybug+** (or `gradle` CLI)

### Steps to Build Release APK
1. Deploy the RAFIYA AI Node.js backend (`npm run build && npm start`) to your HTTPS server (e.g., Cloud Run) with `GEMINI_API_KEY` (and optional `GROQ_API_KEY` / `OPENROUTER_API_KEY`) configured **on the server**.
2. Open `/android/gradle.properties` and set your HTTPS backend URL (do **not** place API keys in Gradle files):
   ```properties
   RAFIYA_BACKEND_URL=https://your-deployed-rafiya-backend.example.com
   ```
3. Generate or attach your release signing keystore (`rafiya-release.jks`), then run from `/android/`:
   - Using Gradle installed on your workstation:
     ```bash
     cd android
     gradle wrapper --gradle-version 8.9
     ./gradlew assembleRelease
     ```
   - Or open `/android/` directly in **Android Studio** and select **Build > Generate Signed Bundle / APK...**.
4. Install on a connected Android 8.0+ (API 26+) device via ADB:
   ```bash
   adb install -r android/app/build/outputs/apk/release/app-release.apk
   ```
5. On first launch in Android:
   - Grant Microphone and Notification permissions when prompted in **Tasks** or **Privacy & Permission Center**.
   - Optionally open **Default Assistant Settings** from **Tasks > Native Android Assistant** to set RAFIYA AI as your Android Digital Assistant.
   - Add the **RAFIYA AI** Quick Settings tile from Android's Quick Settings edit panel.

## Option 2: Installable Android PWA (Immediate Browser Install)
1. Open the deployed HTTPS RAFIYA AI URL in **Chrome for Android**.
2. Tap **Install App** in **Settings** (or Chrome's menu **Install app**).
3. **Important Distinction**: Browser PWA mode runs strictly in the active foreground session and transparently disables native background service simulation.
