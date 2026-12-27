#!/usr/bin/env bash
# 使い捨ての鍵と署名で組み立てる: 100（最初に入れる）、101（更新）、102（署名違い）
set -euo pipefail
T=$RUNNER_TEMP/try; mkdir -p "$T"
printf '%s' "$GOOGLE_SERVICES_JSON" > android/app/google-services.json
export TRY=1 SERVER_URL=http://10.0.2.2:8787 APP_KEY; APP_KEY=$(openssl rand -hex 32); echo "::add-mask::$APP_KEY"; printf %s "$APP_KEY" > "$T/key"
export KEYSTORE_PASS=try-only-pass
for k in a b; do keytool -genkeypair -keystore "$T/$k.p12" -storetype PKCS12 -storepass $KEYSTORE_PASS -alias souba -keyalg RSA -keysize 2048 -validity 30 -dname "CN=try-$k" 2>/dev/null; done
make() { (cd android && BUILD_NO=$1 KEYSTORE_FILE=$2 gradle -q :app:assembleRelease && cp app/build/outputs/apk/release/app-release.apk "$T/$1.apk"); }
make 100 "$T/a.p12"; make 101 "$T/a.p12"; make 102 "$T/b.p12"
ls -l "$T"
