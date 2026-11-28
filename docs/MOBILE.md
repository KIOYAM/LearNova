# Mobile applications (Android + iOS)

Learnova ships a cross-platform React Native client in `mobile/` (Expo SDK 58, React Native 0.88,
TypeScript). One codebase targets **Android and iOS** and uses the same Worker/D1/R2 backend and the same
server-side grading as the web app. It is a native app, not a webview wrapper.

An installable Android APK was built in this session:

```
mobile/artifacts/learnova-2.0.0-arm64-debug.apk   49.5 MB
sha256 22cd3e7f369492d3532006e7219f50a8d60db138aa2c6ca2831cbb56f2728b33
(rebuilt after the browser pass fixed the timer, learning-mode options and multi-attempt flow)
```

Verified with `aapt`/`apksigner`: package `ai.learnova.app`, versionName `2.0.0`, minSdk 24, targetSdk 36,
ABI `arm64-v8a`, launch activity `ai.learnova.app.MainActivity`, debug certificate, and an embedded
Hermes bundle (`assets/index.android.bundle`, 1.33 MB) so it runs without a Metro dev server.
`artifacts/` is git-ignored (large binaries); rebuild it with the steps below.

## What the mobile app does

| Area | Student | Teacher | Admin |
| --- | --- | --- | --- |
| Sign in / register | ✓ | ✓ | ✓ |
| Home with real data | available + upcoming assessments, accuracy, XP, reviews due, recent results | classrooms, students, assessments, submissions | platform counts, top classrooms |
| Classrooms | list + detail, members, shared materials | list, create, detail, invite by email (shareable link), per-assessment results | — |
| Materials | download a shared file with the session token, then open/share it in the device viewer | same | — |
| Assessments | start/resume, server timer, question navigator, submit confirmation, auto-submit at expiry | results table and not-attempted list | — |
| Modes | Learning mode shows server feedback per answer; Demo/Test mode shows nothing until release | — | — |
| Results | score, accuracy, pass state, reviewed answers when the release policy allows | server-graded scores | — |
| Study review | spaced-repetition cards with 1–5 recall ratings | — | — |
| Account | profile, grade/exam/subjects, sign out | same | search, role change, suspend/reactivate |
| Session | token in the OS keystore (`expo-secure-store`), sent as `Authorization: Bearer` | same | same |

Desktop-only authoring (PDF/DOCX import, OCR, AI question generation and review, assessment builder,
folder management and sharing, AI tutor) stays in the web workspace. The phone is built around the
assessment and study journey.

## Architecture

- `mobile/App.tsx` — session bootstrap, role-based tabs, overlay navigation, Android back handling.
- `mobile/src/api.ts` — base URL + Bearer client, secure session store, authenticated downloads.
- `mobile/src/screens/` — auth, role home, attempt runner/result, classes/detail/results, review, admin, settings.
- `mobile/src/ui.tsx`, `theme.ts` — the same paper/ink/brand design language as the web app.
- `mobile/src/types.ts` — response types mirroring the API contract in `docs/ARCHITECTURE.md`.

## Server address

Set on the sign-in screen and stored with the session.

- Android emulator → `http://10.0.2.2:8787` (default).
- iOS simulator → `http://127.0.0.1:8787` (default).
- Physical phone → the computer's Wi-Fi address, e.g. `http://192.168.1.20:8787` (bind the Worker so the
  LAN can reach it for that test only), or an HTTPS deployment for real use.

The debug APK merges `android:usesCleartextTraffic="true"` from the generated debug manifest, so local
HTTP works. A release build should use HTTPS; cleartext is intentionally not enabled for release.

## Build and checks

```bash
cd mobile
npm install
npx tsc --noEmit                                   # passes
npx expo export --platform android --platform ios   # both Hermes bundles built
npx expo start                                      # press "a" (Android) or "i" (iOS, macOS)
```

### Android APK

```bash
cd mobile
npx expo prebuild --platform android
cd android
./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Requirements: JDK 17+ (`JAVA_HOME`) and an Android SDK with platform 36 and build-tools 36
(`ANDROID_HOME`). This workspace used a portable Temurin 21 in `.toolchain/` (git-ignored) and the SDK
already installed on the machine.

Two Windows-specific notes from this session:

1. **260-character path limit.** The native build fails on this repo path because
   `react-native-safe-area-context`'s generated codegen + CMake object paths exceed `MAX_PATH`. The
   successful build was run from a short root (`D:\m`). Use a short root (e.g. `D:\lv`), a CI runner,
   or `npx eas-cli build` instead.
2. **Self-contained debug APK.** Debug variants normally skip the JS bundle and need Metro. Add
   `debuggableVariants = []` inside the `react { … }` block of `android/app/build.gradle` (generated, so
   re-apply after `expo prebuild`) to embed the bundle as in the artifact above.

`assembleRelease` was attempted and failed at the same CMake/Ninja path step; it is expected to work on a
short root or in EAS. A release APK also needs your own keystore (`*.jks`, git-ignored) — none is
included.

### iOS

No iOS binary was produced: that needs macOS/Xcode or `eas build --platform ios` with an Apple
Developer account for device installs. The project is configured (`ai.learnova.app`,
`NSAllowsLocalNetworking`) and the iOS JS bundle builds successfully.

## Verified in this session

- `npx tsc --noEmit` — clean.
- `npx expo export --platform android --platform ios` — both bundles built (~1.6 MB each).
- `npx expo prebuild --platform android` — native project generated.
- `./gradlew assembleDebug` — **BUILD SUCCESSFUL**, APK produced and inspected: correct package, label,
  SDK levels, ABI, launch activity, debug signature, embedded JS bundle.
- The embedded bundle contains the app's screens (spot-checked strings: `Study review`, `Welcome back`,
  `Demo/Test mode`).

## Not verified

- The APK was **not installed on a phone or emulator**: this machine has no AVD and no connected device,
  so runtime screen behaviour on Android hardware, and any iOS run, are unverified. API behaviour is
  covered by the 34-check server suite.
- No release-signed APK/AAB, no Play Store upload, no iOS build.
- Push notifications, offline attempts and camera upload are not implemented.
