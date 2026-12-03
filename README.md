<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/bc8326db-56de-4832-9174-2f1d4d5addc3

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Android APK build with GitHub Actions

See [GITHUB_ACTIONS_APK_GUIDE_BN.md](GITHUB_ACTIONS_APK_GUIDE_BN.md). The workflow is `.github/workflows/android-apk.yml`; it builds a signed debug APK for device testing and an unsigned release APK. A successful cloud build and real-device testing are still required before claiming production readiness.
