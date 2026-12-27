#!/usr/bin/env bash
# 更新のたびに入れ直さずにすむよう、同じ署名を使い続ける。
# 初回だけ署名を作り、暗号化してリポジトリに置く。平文の署名はリポジトリに入らない。
set -euo pipefail
export PASS; PASS=$(node tools/derive.mjs signing); echo "::add-mask::$PASS"
OUT=${RUNNER_TEMP:?}/signing.p12; ENC=android/signing.p12.enc
if [ -f "$ENC" ]; then
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:PASS -in "$ENC" -out "$OUT" || { echo "::error::署名を開けない。Firebaseの秘密鍵を作り直した場合は、android/signing.p12.enc を消して、K9のアプリも一度消してから入れ直す。"; exit 1; }
else
  keytool -genkeypair -keystore "$OUT" -storetype PKCS12 -storepass:env PASS -keypass:env PASS -alias souba -keyalg RSA -keysize 3072 -validity 18250 -dname "CN=kataribe-souba"
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -pass env:PASS -in "$OUT" -out "$ENC"
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    git config user.name "github-actions[bot]"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    git add "$ENC"; git commit -m "暗号化した署名を置く"; git push
  fi
fi
