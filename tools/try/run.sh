#!/usr/bin/env bash
set -uo pipefail
T=$RUNNER_TEMP/try; KEY=$(cat "$T/key"); ADMIN=$(openssl rand -hex 32); ROOT=$PWD; SH=$ROOT/shots; mkdir -p "$SH"; BAD=0
export ANDROID_AVD_HOME=$HOME/.android/avd
PKG=app.kataribe.souba; export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
ok() { echo "OK   $1"; }; ng() { echo "::error::NG $1"; BAD=1; adb exec-out screencap -p > "$SH/ng-$RANDOM.png"; }
want() { local n=$1; shift; if "$@"; then ok "$n"; else ng "$n"; fi; }
ui() { python3 "$ROOT/tools/try/ui.py" "$@"; }
shot() { adb exec-out screencap -p > "$SH/$1.png"; }
ver() { adb shell dumpsys package $PKG | grep -m1 -oE 'versionCode=[0-9]+' | cut -d= -f2; }
note() { for _ in $(seq 1 "${2:-30}"); do adb shell dumpsys notification --noredact | grep -qF "$1" && return 0; sleep 2; done; return 1; }
api() { curl -sS -X "$1" -H "authorization: Bearer $KEY" ${3:+--data "$3"} "http://127.0.0.1:8787$2"; }

node tools/try/trade.mjs > /dev/null 2>&1 & TRADE=$!
cd watcher; npm ci --silent
node -e 'const e=process.env;require("fs").writeFileSync(".dev.vars","APP_KEY="+process.argv[1]+"\nTRADE_URL=http://127.0.0.1:8790/\nFIREBASE_SERVICE_ACCOUNT="+String.fromCharCode(39)+JSON.stringify(JSON.parse(e.FIREBASE_SERVICE_ACCOUNT))+String.fromCharCode(39)+"\n")' "$KEY"
serve() { # serve 版 → その版を配る見張り役を立て直す
  if [ -f "$T/pid" ]; then kill -- -"$(cat "$T/pid")" 2>/dev/null; sleep 3; fi
  rm -f update/*.apk; cp "$T/$1.apk" "update/app-$1.apk"
  local sum; sum=$(sha256sum "$T/$1.apk" | cut -d' ' -f1)
  setsid npx wrangler dev --ip 0.0.0.0 --port 8787 --test-scheduled --var "KEY_OPEN:${OPEN:-0}" --var "ADMIN_KEY:$ADMIN" --var "APP_CODE:$1" --var "APP_SIZE:$(stat -c %s "$T/$1.apk")" --var "APP_SHA256:${2:-$sum}" > "$T/dev.log" 2>&1 & echo $! > "$T/pid"
  for _ in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8787/ && break; sleep 1; done
}
serve 100
adb start-server
emulator -avd k9 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 > "$T/emu.log" 2>&1 &
timeout 120 adb wait-for-device || { echo "::error::仮の端末が立ち上がらない"; tail -30 "$T/emu.log"; kill $TRADE; kill -- -"$(cat "$T/pid")"; pkill -f "emulator.*k9"; exit 1; }
for _ in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done
adb shell input keyevent 82; adb shell settings put global window_animation_scale 0; sleep 8
echo "WebView: $(adb shell dumpsys webviewupdate | grep -m1 -i 'current webview package')"

adb install "$T/100.apk"; adb shell am start -n $PKG/.MainActivity; sleep 6
want "起動" ui wait 相場の見張り 60; shot 1-list
want "端末が通知先に登録された" bash -c 'for i in $(seq 1 30); do curl -sS -H "authorization: Bearer '"$KEY"'" http://127.0.0.1:8787/state | grep -q "\"device\":true" && exit 0; sleep 2; done; exit 1'
ui tap 設定 && sleep 2; want "最新の版だと分かる" ui wait いちばん新しい; shot 2-latest

# 見張りを足し、アプリを閉じたまま、目標に届いた通知が来るか
adb shell input keyevent 3
api PUT /watches '{"watches":[{"id":1,"i":"84700003","s":"83000006","sd":"sell","op":"ge","t":2400,"on":1}]}' | cut -c1-120; echo
curl -s "http://127.0.0.1:8790/set?p=2450" > /dev/null
adb shell am kill $PKG; sleep 2; echo "閉じたあとのプロセス: [$(adb shell pidof $PKG)]"
curl -s "http://127.0.0.1:8787/__scheduled?cron=1-59/5+*+*+*+*"; echo
want "アプリを閉じていても、目標に届いた通知が来る" note "2,450"
adb shell cmd statusbar expand-notifications; sleep 3; shot 3-hit; adb shell cmd statusbar collapse

# 新しい版: 知らせ → 落とす → 許可 → 確認画面 → 入れ替え
serve 101; curl -s "http://127.0.0.1:8787/__scheduled?cron=1-59/5+*+*+*+*"; echo
want "新しい版の知らせが来る" note "新しい版 0.101 がある"
adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity; sleep 4
want "自動で見つけて落とす" ui wait "0.101 が届いた" 60; shot 4-ready
ui tap 新しい版に入れ替える; sleep 4; shot 5-permit; ui dump | head -12
want "許可の画面が開く" bash -c 'adb shell dumpsys activity activities | grep -m3 -iE "mResumedActivity|ResumedActivity" | grep -qi settings'
adb shell appops get $PKG REQUEST_INSTALL_PACKAGES
ui tap "Allow from this source" 15; sleep 2; adb shell input keyevent 4; sleep 5; shot 6-ask; ui dump | head -12
if ! ui wait CANCEL 10; then ui tap 新しい版に入れ替える 5; sleep 5; fi
want "取りやめると、入れ替わらない" bash -c "python3 $ROOT/tools/try/ui.py tap CANCEL 15 && sleep 3 && python3 $ROOT/tools/try/ui.py wait 取りやめ 15"; shot 7-cancel
want "版はまだ100" test "$(ver)" = 100
ui tap 新しい版に入れ替える; sleep 4; shot 8-ask; ui tap INSTALL 15 || ui tap UPDATE 5
for _ in $(seq 1 30); do [ "$(ver)" = 101 ] && break; sleep 2; done
want "版が101に変わった" test "$(ver)" = 101
want "入れ替わった知らせが来る" note "0.101 に入れ替わった"
adb shell am start -n $PKG/.MainActivity; sleep 5
want "見張りが残っている" ui wait マラカイト 30; shot 9-after
want "記録も残っている" bash -c "python3 $ROOT/tools/try/ui.py tap お知らせ && python3 $ROOT/tools/try/ui.py wait 2,450 15"

# 古い WebView での見た目。押してから3秒後と15秒後を撮り、絵の切り替わりが遅れていないかも見る
for t in お知らせ:log 追加:add 設定:set 見張り:list; do ui tap "${t%:*}"; sleep 3; shot "look-${t#*:}-03s"; sleep 12; shot "look-${t#*:}-15s"; done
# 商品は名前で1行、駅は次の欄で1回だけ選ぶ
ui tap 追加; sleep 2; ui tap マラカイト; sleep 3; shot pick-1-item; ui tap 嵐心城; sleep 3; shot pick-2-station
want "商品と駅を1回ずつ選べば値段が出る" ui wait "いま売る値段は 2,450" 15
# パーセントの目標
adb shell input swipe 500 1500 500 700 300; sleep 2; ui tap パーセント; sleep 3; shot pct-1-form
want "パーセントで目標を決められる" ui wait "126% 以上になったら" 15
adb shell input keyevent 3
api PUT /watches '{"watches":[{"id":1,"i":"84700003","s":"83000006","sd":"sell","op":"ge","t":2400,"on":1},{"id":2,"i":"84700003","s":"83000006","sd":"sell","op":"ge","t":110,"on":1,"u":"pct"}]}' > /dev/null
want "パーセントの目標に届いた通知が来る" note "マラカイトが 116%"
adb shell cmd statusbar expand-notifications; sleep 3; shot pct-2-hit; adb shell cmd statusbar collapse
adb shell am start -n $PKG/.MainActivity; sleep 5; ui tap 見張り; sleep 3; shot pct-3-list
want "一覧にパーセントの目標が出る" ui wait "110% 以上で知らせる" 15
# 試しの通知は、画面の見本と同じ形で届く。記録と「知らせ済み」の印は変わらない
mark() { api GET /state | python3 -c 'import json,sys; d=json.load(sys.stdin); print(json.dumps([d["log"],[[w["id"],w["hit"]] for w in d["watches"]]]))'; }
ui tap お知らせ; sleep 3; shot test-1-sample; M=$(mark); ui tap 通知を試しに送る
want "試しの通知が見本と同じ形で届く" note "【試し】マラカイトが 2,448"
adb shell cmd statusbar expand-notifications; sleep 3; shot test-2-arrived; adb shell cmd statusbar collapse; sleep 1
want "試しに送っても、記録と印は変わらない" test "$M" = "$(mark)"
api POST /test; echo; want "中身なしで頼んでも、これまでの文面で届く" note "見張り役からこの端末まで届いた"

# だめなものは入れない: 署名違い、中身が欠けたもの
serve 102; adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity; sleep 5; ui tap 設定
want "署名違いは断る" ui wait 署名の違う 60; shot 10-wrong
serve 102 "$(printf '0%.0s' $(seq 1 64))"; for _ in 1 2 3 4; do adb shell input swipe 500 1300 500 500 300; done; sleep 2; ui tap 新しい版を探す
want "中身が違えば捨てる" ui wait 欠けていた 60
want "ボタンは出ない" ui none 新しい版に入れ替える
want "版は101のまま" test "$(ver)" = 101
# 月の6つの状態と、休ませたとき
code() { curl -s -o /dev/null -w '%{http_code}' -X "$1" -H "authorization: Bearer $3" ${4:+--data "$4"} "http://127.0.0.1:8787$2"; }
moon() { echo "{\"id\":$1,\"i\":\"84700003\",\"s\":\"$2\",\"sd\":\"sell\",\"op\":\"ge\",\"t\":$3,\"on\":$4}"; }
api PUT /watches "{\"watches\":[$(moon 1 83000006 2400 1),$(moon 2 83000006 2500 1),$(moon 3 83000006 2700 1),$(moon 4 83000006 4000 1),$(moon 5 83000001 2400 1),$(moon 6 83000006 2600 0)]}" > /dev/null
adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity
want "もうすぐ、と出る" ui wait もうすぐ 15; want "値段なし、と出る" ui wait 値段なし 15; sleep 2; shot moon-1
adb shell input swipe 500 1500 500 500 400; sleep 2; shot moon-2; adb shell input swipe 500 1500 500 500 400; sleep 2; shot moon-3; adb shell input swipe 500 1500 500 300 400; adb shell input swipe 500 1500 500 300 400; sleep 2; shot moon-4

# 鍵の登録：開けるまでは配った鍵のまま。開けると自分の鍵に替わり、配った鍵では書き換えられない
want "登録を開ける前は、配った鍵で動く" test "$(code GET /state "$KEY")" = 200
OPEN=1; serve 101; adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity; sleep 8
want "登録のあと、配った鍵では見られない" test "$(code GET /state "$KEY")" = 403
want "配った鍵では書き換えられない" test "$(code PUT /watches "$KEY" '{"watches":[]}')$(code PUT /token "$KEY" '{}')" = 403403
want "更新の確認はできる" test "$(code GET /update "$KEY")" = 200
want "アプリは自分の鍵で動く" ui wait もうすぐ 20
ui tap お知らせ; sleep 2; ui tap 通知を試しに送る; want "自分の鍵で、試しの通知が届く" note "【試し】" 
adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity; sleep 6; want "開き直しても動く" ui wait もうすぐ 20
want "登録をやり直せる" test "$(code POST /key/reset "$ADMIN")" = 200
adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity; sleep 8
want "やり直したあと、自動で登録し直す" test "$(code GET /state "$KEY")" = 403; want "画面も動く" ui wait もうすぐ 20; shot key-after
adb logcat -d | grep -E "FATAL EXCEPTION|chromium.*Error" | head -20 || true
kill -- -"$(cat "$T/pid")" 2>/dev/null; rm -f .dev.vars; adb emu kill > /dev/null 2>&1; kill $TRADE; sleep 3; pkill -f qemu-system
exit $BAD
