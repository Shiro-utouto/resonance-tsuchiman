// PC版の試し版。見張り役の本物の計算（watcher/src）を、作り物の値段で動かす。外には一切つながない
//   node tools/pc/server.mjs   →  http://localhost:8790/  小窓は /widget.html
//   /reset?case=full（届いた、もうすぐ、近い、遠い、値段なし、休み）, wait（届いたものなし）, empty, many（50件）, long（長い名前）, down（つながらない）, key, refused, noprice, young（記録がまだ1日半）, gap（記録に抜けがある）, norec（記録を受け取れない）, any（「どこかの駅」の見張り）, old（「どこかの駅」を知らない見張り役）
import http from "node:http";
import { readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { Core } from "../../watcher/src/core.js";
import { History, dayOf, hourOf, merge } from "../../watcher/src/history.js";
import { DatabaseSync } from "node:sqlite";
import { may, whoIs } from "../../watcher/src/auth.js";
import { make } from "../../pc/build.mjs";
const ROOT = fileURLToPath(new URL("../../pc/dist/", import.meta.url)), PORT = Number(process.env.PORT || 8790);
if (!process.env.NOBUILD) await make();
const NAMES = JSON.parse(readFileSync(join(ROOT, "names.json"), "utf8")), rnd = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const byName = {}; for (const [i, m] of Object.entries(NAMES.items)) (byName[m] ??= []).push(i);
const ST = Object.keys(NAMES.stations), now = () => Math.floor(Date.now() / 1000);
// Durable Object の sql と同じ形で使える、手元のSQLite
function db() { const d = new DatabaseSync(":memory:"); return { exec(q, ...a) { const st = d.prepare(q), b = a.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x)); if (!/^SELECT/.test(q)) { st.run(...b); return { toArray: () => [] }; } const o = st.all(...b).map((x) => (x.data ? { ...x, data: x.data.buffer.slice(x.data.byteOffset, x.data.byteOffset + x.data.byteLength) } : { ...x })); return { toArray: () => o }; } }; }
let round = 0, mode = "full", core, box, sql, pushed = 0, asked = 0; const told = new Set(); const came = new Set(), ENV = { PC_KEY: process.env.KEY || "0".repeat(64) };      // came は、使われた試験用の鍵。残り方を調べるためだけに覚える
function trade() {
  const t = now() - 200, stations = ST.map((s) => ({ stationId: s, buyItems: [], sellItems: [] }));
  Object.entries(byName).forEach(([m, ids]) => { const base = 120 + rnd(m) ** 2 * 7000; stations.forEach((st, k) => {
    const id = ids[k % ids.length], a = rnd(m + st.stationId), wob = (rnd(m + st.stationId + round) - 0.5) * 0.04;
    if (rnd("s" + m + st.stationId) > 0.22) { const q = 0.78 + a * 0.40 + (a > 0.985 ? 0.09 : 0) + wob; st.buyItems.push({ itemId: id, price: Math.round(base * q), ti: t - k * 40, quota: q, is_rise: wob > 0 ? 1 : 0 }); }
    if (rnd("b" + m + st.stationId) > 0.86) { const q = 0.8 + a * 0.3; st.sellItems.push({ itemId: id, price: Math.round(base * 0.7 * q), ti: t - k * 40, quota: q, is_rise: a > 0.5 ? 1 : 0 }); }
  }); });
  return { stations };
}
// 値段の記録も作り物。聞かれた商品名の分だけ、いまの値段へつながる40日分をその場で作る
async function past(name) {
  if (told.has(name)) return; told.add(name);
  const p = await core.get("prices", null), t = now(), len = mode === "young" ? 36 : 960, days = new Map();
  for (const sd of ["sell", "buy"]) for (const [s, l] of Object.entries(p?.[sd] ?? {})) for (const [i, c] of Object.entries(l)) {
    if (NAMES.items[i] !== name) continue; const a = rnd(name + s) * 6, w = (k) => 0.07 * Math.sin(k / 9 + a) + 0.05 * Math.sin(k / 61 + a * 2) + 0.02 * (rnd(name + s + Math.floor((t - k * 3600) / 3600)) - 0.5);
    for (let k = 1; k <= len; k++) { if (mode === "gap" && (k % 31 > 22 || k === 2)) continue; const at = t - k * 3600, f = Math.max(0.3, 1 + w(k) - w(0)), d = dayOf(at); if (!days.has(d)) days.set(d, []); days.get(d).push({ s: Number(s), i: Number(i), sd, h: hourOf(at), v: Math.round(c[0] * f), q: Math.round((c[2] ?? 100) * f) }); }
  }
  for (const [d, pts] of days) { const old = sql.exec("SELECT data FROM hist WHERE day = ? AND name = ?", d, name).toArray()[0], b = merge(old?.data, pts); if (b) sql.exec("INSERT INTO hist (day, name, data) VALUES (?, ?, ?) ON CONFLICT (day, name) DO UPDATE SET data = excluded.data", d, name, b); }
}
async function reset(kind) {
  mode = kind; pushed = 0; asked = 0; told.clear(); sql = db(); const m = box = new Map(), store = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)) };
  core = new Core(store, { TRADE_URL: "https://trade.test/", ...ENV }, async () => (mode === "refused" ? new Response("", { status: 403 }) : Response.json(trade())), now, new History(sql, NAMES.items), NAMES.items);
  core.fcm.send = async () => { pushed++; return "sent"; }; if (!process.env.KEY) await store.put("pcs", [{ id: "a1b2c3d4e5f6", mark: "a1b2c3d4e5f6" + "0".repeat(52), name: "寝室のノート", at: now() - 9 * 86400, seen: now() - 3600 }]); await store.put("token", "x".repeat(30)); await core.tick();
  const p = await store.get("prices"), W = [], add = (name, r, o = {}) => { const sd = o.sd || "sell", s = o.s || ST.find((s) => byName[name].some((i) => p?.[sd]?.[s]?.[i])), i = byName[name].find((i) => p?.[sd]?.[s]?.[i]) || byName[name][0], c = p?.[sd]?.[s]?.[i], u = o.u; W.push({ id: 1000 + W.length, i, s, sd, op: sd === "sell" ? "ge" : "le", t: u ? Math.round((c?.[2] ?? 100) * r) : Math.max(1, Math.round((c?.[0] ?? 500) * r)), on: o.on ?? 1, ...(u ? { u } : {}) }); };
  const all = Object.keys(byName);
  if (kind === "any" || kind === "old") {      // 上から：3駅が同時に届く、もうすぐ、パーセント、駅ごと
    const best = (name, sd) => Object.entries(p[sd]).flatMap(([s, l]) => Object.entries(l).filter(([i]) => NAMES.items[i] === name).map(([i, c]) => ({ s, i, v: c[0], q: c[2] }))).sort((a, b) => (sd === "sell" ? b.v - a.v : a.v - b.v)), put = (name, sd, f, u) => { const l = best(name, sd); W.push({ id: 1000 + W.length, i: l[0].i, s: kind === "old" ? l[0].s : "0", sd, op: sd === "sell" ? "ge" : "le", t: f(l), on: 1, ...(u ? { u } : {}) }); };
    put("マラカイト", "sell", (l) => l[2].v); put("コハク", "sell", (l) => Math.round(l[0].v * 1.03)); put("プラモデル", "buy", (l) => Math.round(l[0].v * 0.9)); put("金箔酒", "sell", (l) => Math.round(l[0].q * 1.1), "pct"); add("綿100%生地", 1.1);
  }
  if (["full", "wait", "refused", "down", "key", "noprice", "young", "gap", "norec"].includes(kind)) { if (["full", "young", "gap", "norec"].includes(kind)) add("マラカイト", 0.97, { s: "83000006" }); add("コハク", 1.035, { u: "pct" }); add("金箔酒", 1.1); add("クリスタルフラワー", 1.45); add("鉄筋コンクリートまくらぎ", 1.1, { on: 0 }); const no = all.find((n) => !byName[n].some((i) => p?.sell?.[ST[2]]?.[i])); if (no) add(no, 1, { s: ST[2] }); }
  if (kind === "many") all.slice(0, 50).forEach((n, k) => add(n, 0.98 + k / 90, { on: k % 9 ? 1 : 0 }));
  if (kind === "long") [...all].sort((a, b) => b.length - a.length).slice(0, 8).forEach((n, k) => add(n, 0.98 + k * 0.03, { s: "83000029" }));
  await core.api("PUT", "/watches", { watches: W });
  if (kind === "noprice") { await store.put("prices", null); await store.put("watches", (await store.get("watches")).map((w) => ({ ...w, hit: 0 }))); }
  if (kind !== "empty") { const ev = await store.get("events") ?? { n: 0, list: [] }, old = [1, 2, 3, 4, 5, 6].map((k) => { const w = W[k % (W.length || 1)] ?? { i: "84700003", s: "83000006", sd: "sell", op: "ge", t: 900 }; return { n: k, id: w.id ?? 1, i: w.i, s: w.s === "0" ? "83000006" : w.s, sd: w.sd, op: w.op, t: w.t, v: Math.round(w.t * 1.02), ...(w.s === "0" ? { any: 1, more: [] } : {}), ...(w.u ? { u: w.u, q: w.t + 1, v: 3320 } : {}), at: now() - 86400 * (6 - k) * 0.7 - 5000 }; }); await store.put("events", { n: ev.n + 6, list: [...old, ...ev.list.map((e) => ({ ...e, n: e.n + 6 }))] }); }
}
await reset("full");
const TYPE = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".svg": "image/svg+xml" };
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), send = (code, b) => { r.writeHead(code, { "content-type": "application/json" }); r.end(JSON.stringify(b)); }; let text = ""; for await (const c of q) text += c;
  if (u.pathname === "/reset") { await reset(u.searchParams.get("case") || "full"); return send(200, { ok: true }); }
  if (u.pathname === "/mode") { mode = u.searchParams.get("case"); return send(200, {}); }          // 途中でつながらなくする
  if (u.pathname === "/next") { round++; const st = await core.get("status", {}); await core.store.put("status", { ...st, tried: 0 }); return send(200, { r: await core.tick() }); }   // 次の5分へ進める
  if (u.pathname === "/peek" && process.env.KEY) return send(200, { kept: [...box], pushed, came: [...came] });      // 試験だけ：残ったもの、スマホへ送った数
  if (u.pathname === "/asked") return send(200, { asked });           // 試験だけ：記録を聞かれた回数
  if (["/pc", "/history", "/prices", "/watch", "/watch/delete", "/retry", "/pcs", "/pcs/new", "/pcs/drop", "/pair"].includes(u.pathname)) {
    if (mode === "down") return send(503, {}); if (mode === "key") return send(401, {});
    const { role, me } = await whoIs(q.method, u.pathname, process.env.KEY ? q.headers.authorization : "Bearer " + ENV.PC_KEY, ENV, () => core.book());      // 本番と同じ確かめ方
    if (!role) return send(401, {}); if (!may(role, q.method, u.pathname)) return send(403, {}); if (q.headers.authorization) came.add(q.headers.authorization.slice(7));
    if (u.pathname === "/history") { asked++; if (mode === "norec") return send(500, {}); await past(u.searchParams.get("name")); }
    const [code, b] = await core.api(q.method, u.pathname, text ? JSON.parse(text) : null, Object.fromEntries(u.searchParams), me); if (mode === "old" && b) delete b.any; return send(code, b);
  }
  try { const f = normalize(u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname)).replace(/^[\\/]+/, ""); if (f.includes("..")) throw 0; const b = readFileSync(join(ROOT, f)); r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream", "cache-control": "no-store" }); r.end(b); } catch { send(404, {}); }
}).listen(PORT, "127.0.0.1", () => console.log("http://localhost:" + PORT));
