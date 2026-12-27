# レゾナンス通知マン（自分用の試作）

選んだ商品が決めた値段になったら、K9に通知する。

- `watcher/` 見張り役。Cloudflareで5分ごとに相場を読み、目標に届いたらFirebaseで知らせる
- `android/` K9用アプリ。画面は `app/src/main/assets/index.html`
- `tools/` 組み立ての手伝いと、通知音の合成
- `.github/workflows/build.yml` 「組み立て」を押すと、見張り役の設置からAPK作りまで行う

## データの出どころ

- 値段：相場チェッカー https://resonance.drakontia.com の `/api/trade`。読むのは5分に1回まで。断られたら止まり、アプリで押し直すまで読まない
- 商品名と駅名の表（`names.json`）：https://github.com/drakontia/ResonanceRateChecker の `lib/tradeDb.ts` など（GPL-3.0、2026-12-28に取得）
- 人に配るときは、先に作者へデータの利用を聞き、GPL-3.0の条件も確かめる

## 決めごと

- 「買う値段」は `sellItems`、「売る値段」は `buyItems`。駅から見た名前なので逆になる
- 6時間より古い値段は使わない
- 一度知らせたら、目標から外れてまた届くまでは知らせない
- 書体は Zen Antique と しっぽり明朝（SIL OFL 1.1、`assets/fonts/LICENSE-*.txt`）
- Firebaseの秘密鍵を作り直すと、アプリの鍵と署名も変わる
