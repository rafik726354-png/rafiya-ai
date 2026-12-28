# Premika AI

বাংলা ভয়েস-ভিত্তিক romantic conversation PWA. Android Chrome-এ ব্যবহার করা যায় এবং Add to Home Screen করা যায়।

## Features
- বাংলা speech recognition (browser support required)
- Gemini API দিয়ে বাংলা কথোপকথন
- Browser text-to-speech; বাংলা voice availability ডিভাইস/ব্রাউজারভেদে আলাদা
- Microphone start/stop controls
- Installable PWA and basic offline shell

## Run
Open `index.html` from a local web server or host this folder on HTTPS (for example GitHub Pages). Browser microphone access requires HTTPS or localhost.

Open Settings and enter your own Gemini API key. The key stays in page memory only and is not saved to local storage or repository. Browser-side API calls can expose the key to the browser session and network inspection; use a restricted key and set API restrictions/quotas in Google AI Studio/Cloud. Never commit a key.

## Notes
- This is a web app/PWA, not a compiled APK.
- Speech recognition and Bengali voice output depend on Android browser/device support.
- AI character is fictional and should not replace real relationships or professional support.
