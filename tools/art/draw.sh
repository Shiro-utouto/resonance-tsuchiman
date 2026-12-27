#!/usr/bin/env bash
# Edge か Chrome で挿絵を描く: draw.sh hero 控えの画像.png （SIZE=幅,高さ、TMP_PROFILE=使い捨ての置き場）
B="${BROWSER_BIN:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
"$B" --headless=new --ignore-gpu-blocklist --enable-logging=stderr --user-data-dir="${TMP_PROFILE:?}" --window-size="${SIZE:-1290,1230}" --timeout=40000 --virtual-time-budget=20000 --screenshot="$2" "http://localhost:8791/$1.html" 2>&1 | grep -E "CONSOLE|bytes written" | cut -c1-600
