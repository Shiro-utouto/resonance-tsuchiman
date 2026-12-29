// 置いた見張り役が動くかを確かめる。鍵や端末の合言葉は表示しない。
import { createHash, createSign } from "node:crypto";
import { execFileSync } from "node:child_process";
const url = process.env.SERVER_URL, [app, key] = ["app", "admin"].map((x) => execFileSync("node", ["tools/derive.mjs", x], { encoding: "utf8" }));
const call = async (path, k) => { const r = await fetch(url + path, { headers: k ? { authorization: `Bearer ${k}` } : {} }); return [r.status, await r.json().catch(() => null)]; };
console.log("鍵なし:", (await call("/state"))[0], "（401なら正しい）");
console.log("PCを足す口: 鍵なしで番号を出す", (await fetch(url + "/pcs/new", { method: "POST", body: "{}" })).status, "（401）、形の違う番号", (await fetch(url + "/pair", { method: "POST", body: "{}" })).status, "（400。401なら、番号に対応する前の見張り役）");
const [s1, st] = await call("/state", key);
console.log("状態:", s1, "見張り", st?.watches?.length, "件、端末の登録", st?.device);
// 配ったAPKの鍵。端末の登録が済めば403。書き換えは、読めないと分かった時だけ空の中身で試す（登録の前に試すと見張りを変えかねない）
const [sa1] = await call("/state", app);
const put = async (path) => (await fetch(url + path, { method: "PUT", headers: { authorization: `Bearer ${app}` }, body: "{}" })).status;
console.log("配った鍵:", sa1 === 403 ? `締め出し済み（読む 403、見張り ${await put("/watches")}、届け先 ${await put("/token")}）` : `まだ使える（${sa1}）。端末の登録がまだ`);
const [s2, p] = await call("/prices", key);
const rows = JSON.stringify(p?.prices ?? null);
console.log("値段:", s2, "読み取りの状態", JSON.stringify(p?.status), "データ", rows.length, "文字");
const at0 = p?.status?.read, c = {};
for (const side of Object.values(p?.prices ?? {})) for (const st of Object.values(side)) for (const [, ti] of Object.values(st)) c[ti] = (c[ti] ?? 0) + 1;
console.log("値の古さ（読んだ時点で何分前:件数）", Object.keys(c).sort((a, b) => b - a).slice(0, 12).map((t) => `${Math.round((at0 - t) / 60)}:${c[t]}`).join(" "));
// 自動更新：鍵なしでは落とせず、鍵があれば名乗った通りの中身が届くか
const [, up] = await call("/update", app);
const shut = await Promise.all(["/update", "/update/apk", `/app-${up?.code}.apk`].map(async (x) => (await fetch(url + x)).status));
const file = await fetch(url + "/update/apk", { headers: { authorization: `Bearer ${app}` } }), bytes = Buffer.from(await file.arrayBuffer());
const same = file.status === 200 && bytes.length === up?.size && createHash("sha256").update(bytes).digest("hex") === up.sha256;
console.log("更新: 版", up?.name, "大きさ", bytes.length, "中身の一致", same, "鍵なし", shut.join(","), "指紋", up?.sha256);
// Firebaseの鍵で送信の権限があるか。validate_only と存在しない宛先なので、どこにも届かない
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT), now = Math.floor(Date.now() / 1000), b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const head = `${b({ alg: "RS256", typ: "JWT" })}.${b({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 })}`;
const jwt = `${head}.${createSign("RSA-SHA256").update(head).sign(sa.private_key, "base64url")}`;
const t = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
const at = (await t.json()).access_token; if (at) console.log(`::add-mask::${at}`);
const m = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify({ validate_only: true, message: { token: "not-a-real-device", data: { kind: "test" } } }) });
const e = await m.json();
console.log("Firebase:", "鍵", t.status, "送信口", m.status, e?.error?.status ?? "", "（400 INVALID_ARGUMENTなら、宛先がないだけで権限はある）");
if (!same || shut.some((x) => x !== 401) || s1 !== 200 || !p?.prices || !p?.status?.read || !at || m.status === 403) { console.log("::error::動いていないところがある"); process.exit(1); }
