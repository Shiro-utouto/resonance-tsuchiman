#!/usr/bin/env bash
# 見張り役の住所を調べ、次の手順へ渡す。記録には出さない。
set -euo pipefail
SUB=$(curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/subdomain" | jq -r '.result.subdomain // empty' | tr -d '\r')     # Windowsの jq は行の終わりに余分な字を付ける
if ! [[ "$SUB" =~ ^[a-z0-9-]+$ ]]; then echo "::error::見張り役の住所が分からない。Cloudflareの Workers & Pages を一度開いてから、やり直してください。"; exit 1; fi
echo "::add-mask::kataribe-souba.$SUB.workers.dev"
echo "::add-mask::$SUB"
echo "url=https://kataribe-souba.$SUB.workers.dev" >> "$GITHUB_OUTPUT"
