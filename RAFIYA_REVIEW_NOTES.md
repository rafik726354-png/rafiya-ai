# RAFIYA AI — Review Notes (2026-12-03)

## Changes applied in this review

1. `server/agentEngine.ts` now injects the server runtime date/time formatted for `Asia/Dhaka` into the agent system instruction.
2. The system instruction explicitly tells the model to treat that runtime clock as authoritative, not to claim that the current year is 2024, and to disclose when live search cannot be completed.
3. The planning prompt also receives the runtime date and asks the planner to enable live search for current/latest/recent questions.
4. If the Gemini planning call fails, a Bengali/English keyword fallback routes obvious latest/current questions to the `web_search` agent instead of silently using offline model knowledge.
5. `metadata.json` now identifies the project as RAFIYA AI.
6. `README.md` now points to the AI Studio project URL supplied by the user.

## Checks performed here

- The edited TypeScript file passed Node's TypeScript syntax check using `node --experimental-strip-types --check server/agentEngine.ts`.
- The date helper was executed independently and returned the runtime date in `Asia/Dhaka` as `2026-12-03` during this review.
- Full dependency installation did not finish within the available command time, so the complete TypeScript type-check and Vite production build were **not rerun**.
- Native Android APK compilation and device testing were **not performed**: Gradle, Android SDK/ADB and a physical device are not available in this environment.

## Important findings still requiring work

- The archive has no Gradle Wrapper (`gradlew`, `gradlew.bat`, or `gradle/wrapper/gradle-wrapper.properties`). The Android build guide assumes Gradle is available, so APK compilation is not one-click yet.
- The Kotlin foreground service is a notification/state service. It does not itself run an autonomous background agent queue or continuously listen for voice. The voice interaction session currently launches the app; it is not a complete hands-free voice assistant.
- The service declares `dataSync|microphone`; Android 15 places time limits on `dataSync` foreground services, and microphone foreground services have start/permission restrictions. This needs a deliberate Android lifecycle redesign and real-device validation before claiming persistent always-on assistant behavior.
- `package.json` does not define a unit/integration test script. The supplied `TESTING_REPORT.md` is a report, not a reproducible test suite.
- `README.md` and `metadata.json` were stale and did not identify the current RAFIYA AI project correctly; they were updated in this review.

This patch does not claim that the production build or APK has been completed.
