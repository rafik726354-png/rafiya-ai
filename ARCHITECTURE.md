# RAFIYA AI — Architecture & Integration Documentation

## 1. System Architecture
RAFIYA AI is a full-stack, Android-first autonomous personal AI assistant combining an Express + TypeScript backend, a React + Vite + Tailwind CSS v4 frontend, a Firebase Firestore/Auth/App Check cloud sync layer, and a native Kotlin Android application (`/android/`).

### Backend (`server.ts` & `server/*`)
- **HTTP & SSE Server (`server.ts`)**: Exposes `/api/health`, `/api/providers`, `/api/audit-logs`, `/api/audit-logs/clear`, `/api/security/recon`, `/api/security/code-audit`, `/api/agent/stream`, `/api/agent/cancel`, `/api/agent/approve`, `/api/voice/tts`, `/api/voice/transcribe`, and `/api/termux/*`. Applies security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) and sliding-window per-IP rate limiting.
- **Multi-Provider AI Brain (`server/geminiClient.ts`, `server/aiProviders.ts`)**:
  - Primary engine uses the official `@google/genai` SDK strictly server-side (`process.env.GEMINI_API_KEY`) defaulting to `gemini-4-hydrogen` (Free Tier) and `gemini-3.1-flash-lite` (Free Tier Fast).
  - Optional free-tier providers (`GROQ_API_KEY` for `llama-3.3-70b-versatile` / `llama-3.1-8b-instant` and `OPENROUTER_API_KEY` for `:free` models) run via OpenAI-compatible SSE streaming.
  - Quota-aware fallback (`autoFallback`) automatically fails over on HTTP `429` / `503` / `PROVIDER_KEY_MISSING` across configured free models/providers and logs every failover transparently.
- **Modular 10-Agent Orchestrator (`server/agentEngine.ts`)**:
  - `orchestrator`, `research`, `web_search`, `coding`, `code_review`, `android_dev`, `termux`, `file_analysis`, `report_writing`, `security_audit`.
  - Decomposes requests into verified `TaskStep` items, enforces human-in-the-loop approval gates, supports `AbortController` cancellation, and runs deterministic verification before marking steps complete.
- **Cybersecurity & Linux Engine (`server/securityScanner.ts`, `server/termuxBridge.ts`, `server/auditLog.ts`)**:
  - **Authorized Recon**: Requires explicit scope justification + target authorization confirmation; pre-resolves DNS and blocks loopback, RFC1918, CGNAT, link-local metadata (`169.254.*`), and `.local`/`.internal` targets; inspects `A/AAAA/MX/TXT/NS` records, TLS certificates, 17 allowlisted service ports, and HTTP security headers + `security.txt`.
  - **Static Code Security Auditor**: Scans uploaded/pasted source code line-by-line for hardcoded secrets, SQL string concatenation, shell execution patterns, DOM XSS sinks, dynamic `eval`, TLS bypass, and weak hashes (`MD5`/`SHA-1`).
  - **Optional Termux Bridge**: Works 100% without Termux; strict 14-command read-only allowlist (`uname -a`, `whoami`, `pwd`, `ls -la`, `df -h`, `free -m`, `uptime`, `date`, `termux-info`, `termux-battery-status`, `pkg list-installed`, `git status`, `node -v`, `python --version`); Bearer token kept strictly in active client session memory.
  - **Session Audit Log**: Ring buffer recording agent runs, provider fallbacks, approvals, security recon, code audits, and Termux commands.

### Native Android Application (`/android/`)
- **`MainActivity.kt` & `androidBridge.ts`**: WebView host loading `BuildConfig.RAFIYA_BACKEND_URL` with explicit runtime `RECORD_AUDIO` and `POST_NOTIFICATIONS` permission checks and a `@JavascriptInterface RafiyaAndroid` bridge.
- **`AssistantForegroundService.kt`**: Real OS Foreground Service (`dataSync|microphone`, `START_STICKY`) with ongoing notification controls (**Start/Resume**, **Pause**, **Stop**) backed by `AssistantStateStore` (`SharedPreferences`).
- **`RafiyaVoiceInteractionService.kt` & `RafiyaVoiceInteractionSessionService.kt`**: Android `VoiceInteractionService` integration allowing user-configured Digital Assistant (`ACTION_ASSIST`) launch.
- **`RafiyaQuickSettingsTileService.kt`**: Quick Settings Tile toggling active/paused assistant state directly from the Android notification shade.
- **`BatteryOptimizationHelper.kt` & `network_security_config.xml`**: Direct battery exemption request helper and HTTPS-only network policy (allowing `127.0.0.1`/`localhost` solely for local Termux companion bridging).

### Persistence & Cloud Security (`src/lib/firebase.ts`, `firestore.rules`, `firebase-blueprint.json`)
- Local-first `localStorage` cache for offline usability plus Google Sign-In and tenant-isolated Firestore collections (`/users/{uid}/settings/preferences`, `/users/{uid}/conversations/{id}/messages/{id}`, `/users/{uid}/tasks/{id}`).
- Optional Firebase App Check via `VITE_FIREBASE_APP_CHECK_SITE_KEY` (reCAPTCHA v3).
