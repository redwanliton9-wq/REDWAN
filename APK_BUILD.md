# Building the REDTEXT Android APK (`com.sas.redtext`)
*Organised by SAS*

The `/android-apk` folder contains a complete native Android Kotlin project (`MainActivity.kt` + `AndroidManifest.xml`) pre-configured for:
- Full-screen **REDTEXT** WebRTC calls & live messaging
- **Bluetooth Earbuds Microphone (HFP / SCO / BLE Audio)** automatic `AudioManager` communication routing
- Runtime Android permissions (`RECORD_AUDIO`, `CAMERA`, `BLUETOOTH_CONNECT`, `POST_NOTIFICATIONS`)
- Custom REDTEXT red **`R`** app launcher icons

## Option A: Build Native APK in Android Studio / Command Line
1. Open the `android-apk/` folder in **Android Studio** (or install Android SDK + JDK 17).
2. Point it to your hosted REDTEXT HTTPS server URL:
   ```bash
   cd android-apk
   REDTEXT_SERVER_URL="https://your-redtext-domain.com" gradle assembleDebug
   ```
   Output APK: `android-apk/app/build/outputs/apk/debug/app-debug.apk` (rename to `REDTEXT.apk` and install on Android).

For a Play Store signed release APK:
```bash
REDTEXT_SERVER_URL="https://your-redtext-domain.com" gradle assembleRelease
```

## Option B: Generate APK from Live Website via Bubblewrap (TWA)
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://your-redtext-domain.com/manifest.json
bubblewrap build
```
Then set `ANDROID_APK_SHA256` on your REDTEXT server `.env` so `/.well-known/assetlinks.json` verifies your APK automatically.

## Option C: GitHub Actions Cloud APK Build (No Android Studio Needed)
Push this repo to GitHub and run the **Build REDTEXT Android APK** workflow under **Actions** to download the compiled `.apk` artifact.
