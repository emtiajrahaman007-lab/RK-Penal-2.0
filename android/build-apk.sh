#!/usr/bin/env bash
# Build installable RK Aim Lab APK locally.
# Requires JDK 17 + Android SDK (platform android-34, build-tools 34.0.0).
set -euo pipefail
cd "$(dirname "$0")"

export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
if [ ! -d "$ANDROID_HOME" ]; then
  echo "Android SDK not found at $ANDROID_HOME. Install Android Studio or set ANDROID_HOME." >&2
  exit 1
fi

if command -v gradle >/dev/null 2>&1; then
  gradle assembleRelease assembleDebug
else
  echo "Gradle not on PATH. Open the android/ folder in Android Studio and run Build > Build APK(s)," >&2
  echo "or install Gradle 8.7+ (https://gradle.org/install/)." >&2
  exit 1
fi

echo
echo "APKs ready:"
ls -lh app/build/outputs/apk/release/app-release.apk app/build/outputs/apk/debug/app-debug.apk
