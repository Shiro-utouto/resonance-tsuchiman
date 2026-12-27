#!/usr/bin/env bash
# 試し版を組み立てる。鍵は使わない。JAVA_HOME は JDK 17、ANDROID_HOME は SDK の場所、GRADLE は gradle 8.11 の場所
set -euo pipefail
cd "$(dirname "$0")/../../android"
PREVIEW=1 SERVER_URL=http://10.0.2.2:8787 APP_KEY=preview BUILD_NO="${BUILD_NO:-1}" "${GRADLE:-gradle}" -q :app:assembleDebug
ls -l app/build/outputs/apk/debug/app-debug.apk
