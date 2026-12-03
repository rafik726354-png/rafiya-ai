# RAFIYA AI — GitHub Actions দিয়ে APK তৈরি (বাংলা নির্দেশিকা)

এই প্রজেক্টে `.github/workflows/android-apk.yml` যোগ করা হয়েছে। GitHub-এ কোড আপলোড করার পর workflow চালিয়ে Android APK তৈরি করা যাবে। এই ZIP নিজে APK নয়; GitHub Actions-এ build সফল হলে APK artifact তৈরি হবে।

## একবারের সেটআপ

1. GitHub-এ নিজের একটি **নতুন private repository** তৈরি করুন, যেমন `rafiya-ai`। আগের অন্য প্রজেক্টের repository-তে ভুল করে আপলোড করবেন না।
2. এই ZIP extract করুন। ভেতরের সব ফাইল ও `.github` ফোল্ডারসহ repository-র root-এ upload করুন। `.github` hidden folder-টি বাদ দেবেন না।
3. GitHub repository-তে **Actions** tab খুলুন। প্রথমবার workflow enable করার অনুমতি চাইলে enable করুন।
4. Actions → **Build RAFIYA AI Android APK** → **Run workflow** → Run workflow চাপুন। অথবা `android/`-এর ফাইল পরিবর্তন push করলে workflow নিজে চালু হবে।
5. Build শেষ হলে সবুজ **Success** status খুলুন। নিচের **Artifacts** অংশে `RAFIYA-AI-Android-APKs` ZIP ডাউনলোড করুন।
6. ZIP extract করে `app-debug.apk` ফোনে ইনস্টল করুন। Android চাইলে Chrome/Files-এর জন্য “Install unknown apps” অনুমতি দিন।

## Backend URL

Android build file-এ আগে থেকে একটি HTTPS backend URL fallback হিসেবে আছে। নিজের deployed backend আলাদা হলে GitHub repository → Settings → Secrets and variables → Actions → Variables-এ `RAFIYA_BACKEND_URL` নামে **Repository variable** তৈরি করে HTTPS URL দিন। API key এখানে দেবেন না।

## Artifact দুটির পার্থক্য

- `app-debug.apk`: Android debug signing দিয়ে সাইন করা; ফোনে পরীক্ষামূলক ইনস্টলের জন্য ব্যবহার করুন। এটি Play Store release নয়।
- `app-release-unsigned.apk`: release build, কিন্তু signing key ছাড়া unsigned। সরাসরি ইনস্টল করা যাবে না। Release keystore দিয়ে সাইন করতে হবে।

## গুরুত্বপূর্ণ নিরাপত্তা

- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, Firebase private credentials বা bridge token GitHub source code-এ লিখবেন না। Backend host-এর server-side secrets-এ রাখুন।
- GitHub repository public করার প্রয়োজন নেই; private রাখাই ভালো।
- Build Success মানে APK compile হয়েছে—এটি microphone, background service, VoiceInteractionService বা বাস্তব ফোনের সব আচরণ সঠিক প্রমাণ করে না। APK ইনস্টল করে আলাদাভাবে পরীক্ষা করতে হবে।

## সমস্যা হলে

Actions tab-এর ব্যর্থ run খুলে প্রথম লাল step-এর error log কপি করুন। API key বা token-সহ কোনো secret log এখানে পাঠাবেন না।
