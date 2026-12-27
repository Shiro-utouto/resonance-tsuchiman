#!/usr/bin/env bash
# 足りない鍵や入れ違いを、組み立ての前に日本語で知らせる。値そのものは表示しない。
bad=0
say() { echo "::error::$1"; bad=1; }
[ -n "$A" ] || say "CLOUDFLARE_API_TOKEN が入っていない。"
[ -n "$B" ] || say "CLOUDFLARE_ACCOUNT_ID が入っていない。"
if [ -z "$SA" ]; then say "FIREBASE_SERVICE_ACCOUNT が入っていない。"
elif ! jq -e '.type=="service_account" and (.private_key|length>1000) and .client_email and .token_uri and .project_id' <<<"$SA" >/dev/null 2>&1; then say "FIREBASE_SERVICE_ACCOUNT の中身が、サービスアカウントの秘密鍵のJSONではない。"; fi
if [ -z "$GS" ]; then say "GOOGLE_SERVICES_JSON が入っていない。"
elif ! jq -e '[.client[].client_info.android_client_info.package_name]|index("app.kataribe.souba")!=null' <<<"$GS" >/dev/null 2>&1; then say "GOOGLE_SERVICES_JSON が違う。パッケージ名 app.kataribe.souba のアプリの google-services.json を入れる。"; fi
if [ $bad = 0 ] && [ "$(jq -r .project_id <<<"$SA")" != "$(jq -r .project_info.project_id <<<"$GS")" ]; then say "Firebaseの2つのファイルが、別々のプロジェクトのもの。"; fi
exit $bad
