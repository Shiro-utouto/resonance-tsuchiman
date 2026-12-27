// 置いた見張り役が動くかを確かめる。鍵や端末の合言葉は表示しない。
import { createSign } from "node:crypto";
import { execFileSync } from "node:child_process";
const url = process.env.SERVER_URL, key = execFileSync("node", ["tools/derive.mjs", "app"], { encoding: "utf8" });
const call = async (path, k) => { const r = await fetch(url + path, { headers: k ? { authorization: `Bearer ${k}` } : {} }); return [r.status, await r.json().catch(() => null)]; };
console.log("鍵なし:", (await call("/state"))[0], "（401なら正しい）");
const [s1, st] = await call("/state", key);
console.log("状態:", s1, "見張り", st?.watches?.length, "件、端末の登録", st?.device);
const [s2, p] = await call("/prices", key);
const rows = JSON.stringify(p?.prices ?? null);
console.log("値段:", s2, "読み取りの状態", JSON.stringify(p?.status), "データ", rows.length, "文字");
const at0 = p?.status?.read, c = {};
for (const side of Object.values(p?.prices ?? {})) for (const st of Object.values(side)) for (const [, ti] of Object.values(st)) c[ti] = (c[ti] ?? 0) + 1;
console.log("値の古さ（読んだ時点で何分前:件数）", Object.keys(c).sort((a, b) => b - a).slice(0, 12).map((t) => `${Math.round((at0 - t) / 60)}:${c[t]}`).join(" "));
// Firebaseの鍵で送信の権限があるか。validate_only と存在しない宛先なので、どこにも届かない
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT), now = Math.floor(Date.now() / 1000), b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const head = `${b({ alg: "RS256", typ: "JWT" })}.${b({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 })}`;
const jwt = `${head}.${createSign("RSA-SHA256").update(head).sign(sa.private_key, "base64url")}`;
const t = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
const at = (await t.json()).access_token; if (at) console.log(`::add-mask::${at}`);
const m = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify({ validate_only: true, message: { token: "not-a-real-device", data: { kind: "test" } } }) });
const e = await m.json();
console.log("Firebase:", "鍵", t.status, "送信口", m.status, e?.error?.status ?? "", "（400 INVALID_ARGUMENTなら、宛先がないだけで権限はある）");
if (s1 !== 200 || !p?.prices || !p?.status?.read || !at || m.status === 403) { console.log("::error::動いていないところがある"); process.exit(1); }
