# レゾナンス通知マン（自分用の試作）

選んだ商品が決めた値段になったら、K9に通知する。

- `watcher/` 見張り役。Cloudflareで5分ごとに相場を読み、目標に届いたらFirebaseで知らせる
- `android/` K9用アプリ。画面は `app/src/main/assets/index.html`
- `tools/` 組み立ての手伝いと、通知音の合成。`tools/preview/` は試し版、`tools/art/` は挿絵
- `.github/workflows/build.yml` 「組み立て」を押すと、見張り役の設置からAPK作りまで行う

## データの出どころ

- パーセント：相場チェッカーの画面と同じ数字で、`quota` の100倍を丸めたもの。登録した時からの変化率ではない。分からない商品では出さず、パーセントの目標でも知らせない
- 値段：相場チェッカー https://resonance.drakontia.com の `/api/trade`。読むのは5分に1回まで。断られたら止まり、アプリで押し直すまで読まない
- 商品名と駅名の表（`names.json`）：https://github.com/drakontia/ResonanceRateChecker の `lib/tradeDb.ts` など（GPL-3.0、2026-12-28に取得）
- 人に配るときは、先に作者へデータの利用を聞き、GPL-3.0の条件も確かめる

## 決めごと

- 「買う値段」は `sellItems`、「売る値段」は `buyItems`。駅から見た名前なので逆になる
- 6時間より古い値段は使わない
- 一度知らせたら、目標から外れてまた届くまでは知らせない
- 書体は Zen Antique と しっぽり明朝（SIL OFL 1.1、`assets/fonts/LICENSE-*.txt`）
- Firebaseの秘密鍵を作り直すと、アプリの鍵と署名も変わる

## 引き継ぎ（PCで開発を続ける人へ）

### 作り

- `watcher/src/`：`index.js` 入口と鍵の確認、`core.js` 見張りと通知とアプリからの操作、`logic.js` 値段の判定、`fcm.js` Firebaseへの送信
- `android/app/src/main/java/app/kataribe/souba/`：`MainActivity` 画面と端末のつなぎ、`Api` 見張り役との通信、`Notify` 通知、`Update`・`UpdateReceiver` 自動更新、`Quiet` 静かな時間（端末の時計の時間帯）
- 画面は `assets/index.html` 1枚で、端末の機能は `window.Native` から呼ぶ。Android 9 の古い WebView でも動く書き方にする（`?.` や `??` は使わない。`button` に `display:grid` は効かないので flex で並べる。書体の `format("woff2")` は引用符がないと読まれない）
- 絵は `assets/art/`。挿絵、板、羊皮紙、赤いボタン、語り手の顔は `tools/art/` の自作のシェーダーで描いたもので、外の素材は使っていない
- 見た目の決まり：地は暗い革の板と金の細い枠。羊皮紙は語り手の言葉と誓いの文だけ、赤いボタンは画面の主な操作だけに使う。炎が揺れるのは目標に届いた見張りだけ（重くなるため）
- 外の文字を増やすときは `assets/fonts/fonts.css` の範囲にあるか確かめる（書体は使う字だけに絞ってある）
- 自動更新：アプリは開いたとき（30分に1回まで）と設定の「新しい版を探す」で `/update` を見て、`/update/apk` を落とす。大きさ、SHA-256、アプリ名、版の番号、署名を確かめてから、端末の確認画面を出す。どちらの住所もアプリの鍵がないと 401 になる

### 試し方

- 試し版（手元のエミュレーター用。鍵はいらない）：`node tools/preview/server.mjs` を動かし、`tools/preview/build.sh` でAPKを作って入れる。別のアプリ `app.kataribe.souba.dev` として入り、作った値段だけで動くので、本番にもK9の通知先にも触れない。`tools/preview/flow.mjs` でひと通りの操作を確かめる。Firebaseの通知は試せない
- 挿絵の描き直し：`node tools/art/serve.mjs` を動かし、`tools/art/draw.sh hero 控え.png`（ほかに `parts`、`icon`）。`icon` でできる `assets/art/icon.webp` は `res/drawable-nodpi/ic_face.webp` に移す
- 見張り役：`cd watcher && npm ci && npm test`
- 仮の端末（GitHub Actions の「仮の端末で試す」）：Android 9 で、起動、アプリを閉じたままの通知、更新、取りやめ、署名違いと欠けたファイルの拒否を試す。組み立て機の中だけで動き、本番の見張り役とKenの端末には触れない。15分ほどかかる
- 本番（「確かめる」）：見張り役が相場を読めるか、版の配布、署名を見る。端末には何も送らない

### 「組み立て」を押すと起きること（本番に効く）

1. APKを組み立てる。版の番号は実行の番号（`build-N`、`0.N`）
2. 動いている見張り役を、いまの `watcher/` の中身で置き換える。見張りの一覧と端末の登録は残る
3. 新しいAPKを見張り役に置く。5分以内にKenの端末へ「新しい版がある」と音なしの通知が1回届き、アプリを開くと落ちてくる
4. APKを Releases に出す

試しに押すものではない。Kenに渡してよい版ができてから押す。秘密鍵4つはGitHubのSecretsにあり、手元には要らない。

### 守ること

- 相場チェッカーを読むのは5分に1回まで。試験では作った値段（`tools/try/trade.mjs`）を使う
- 鍵、`google-services.json`、署名の平文をリポジトリに入れない。`android/signing.p12.enc` は消さない（消すと上書き更新ができなくなる）
- アプリ名 `app.kataribe.souba` を変えない。変えると別のアプリになる
- 通知が届くのは、最後にアプリを開いた1台だけ。本番の鍵で組み立てたものをエミュレーターで開くと、K9に届かなくなる。そのあとK9で開き直せば戻る

### まだ確かめていないこと

- K9の実機での動き全部（通知、見た目、省電力で止められないか、更新の確認画面）
- 新しい見た目の、K9と Android 9 の古い WebView での表示と滑らかさ。エミュレーター（Android 16）で見張り50件を送ると、前の画面が毎秒39〜46コマ、新しい画面が30〜33コマだった
- 新しい見た目を入れた本番用の組み立て。手元に鍵がないので、試し版しか組み立てていない
- 「買う値段」「売る値段」がゲームの画面と合うか。Kenがあとで見比べる
- 値の古さ。読んだ時点で駅によって3〜53分前の値だった。その間にゲームで変わったかは分からない
