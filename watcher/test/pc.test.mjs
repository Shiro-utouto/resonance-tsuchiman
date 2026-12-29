// 記録、PC用の口、鍵の区別。値段はすべてテスト用に作ったもの。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { compact } from "../src/logic.js";
import { Core } from "../src/core.js";
import { History, KEEP, MAX_ROWS, PARTS, dayOf, hourOf } from "../src/history.js";
import { digest, may, whoIs } from "../src/auth.js";

const T0 = 1_800_000_000, NAMES = JSON.parse(readFileSync(new URL("../../android/app/src/main/assets/names.json", import.meta.url), "utf8")).items;
const W = { id: 1, i: "84700003", s: "83000006", sd: "sell", op: "ge", t: 2400, on: 1 };
// Durable Object の sql と同じ形で使える、手元のSQLite
function db() {
  const d = new DatabaseSync(":memory:"), o = { writes: 0, exec(q, ...a) {
    const st = d.prepare(q), b = a.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x));
    if (!/^SELECT/.test(q)) { o.writes += Number(st.run(...b).changes); return { toArray: () => [] }; }
    const r = st.all(...b).map((x) => (x.data ? { ...x, data: x.data.buffer.slice(x.data.byteOffset, x.data.byteOffset + x.data.byteLength) } : { ...x }));
    return { toArray: () => r };
  } };
  return o;
}
function rig({ env = {}, history = null, push = () => Response.json({ name: "x" }) } = {}) {
  const r = { now: T0, m: new Map(), sell: 2000, reads: 0, pushed: 0, push };
  const store = { get: async (k) => structuredClone(r.m.get(k)), put: async (k, v) => void r.m.set(k, structuredClone(v)) };
  r.core = new Core(store, { TRADE_URL: "https://trade.test/", ...env }, async () => { r.reads++; return Response.json({ stations: [{ stationId: W.s, buyItems: [{ itemId: W.i, price: r.sell, ti: r.now - 60, quota: r.sell / 2000, is_rise: 1 }] }] }); }, () => r.now, history);
  r.core.fcm.send = async () => { const x = await r.push(); if (x.ok) r.pushed++; return x.ok ? "sent" : "failed"; };
  r.go = async (sec = 300) => { r.now += sec; return r.core.tick(); };
  r.api = async (m, p, b, q) => r.core.api(m, p, b, q);
  return r;
}

test("上がり下がりの印を残す。パーセントが分からなければ付けない", () => {
  const at = (x) => compact({ stations: [{ stationId: "8", buyItems: [{ itemId: "1", price: 100, ti: T0, ...x }] }] }, T0).sell[8][1];
  assert.deepEqual(at({ quota: 1.1, is_rise: 1 }), [100, T0, 110, 1]); assert.deepEqual(at({ quota: 1.1, is_rise: false }), [100, T0, 110, 0]);
  assert.deepEqual(at({ quota: 1.1 }), [100, T0, 110]); assert.deepEqual(at({ is_rise: 1 }), [100, T0]);
});
test("スマホに送れなくてもPCに残り、PCには1回だけ、スマホには送れるまで試す", async () => {
  const r = rig({ push: () => new Response("", { status: 503 }) }); await r.api("PUT", "/watches", { watches: [W] }); r.sell = 2450;
  await r.go(); await r.go(); await r.go();
  let p = (await r.api("GET", "/pc"))[1]; assert.equal(p.events.length, 1); assert.equal(p.seq, 1); assert.equal(p.events[0].v, 2450); assert.equal(p.log.length, 0);
  r.push = () => Response.json({}); await r.go(); await r.go(); assert.equal(r.pushed, 1);
  assert.equal((await r.api("GET", "/pc", null, { after: "1" }))[1].events.length, 0);
  r.sell = 2000; await r.go(); r.sell = 2500; await r.go(); p = (await r.api("GET", "/pc", null, { after: "1" }))[1];
  assert.deepEqual(p.events.map((e) => [e.n, e.v]), [[2, 2500]]); assert.equal(r.pushed, 2);
});
test("PC用に残せなくても、次の回にスマホへ届く", async () => {
  const r = rig(); await r.api("PUT", "/watches", { watches: [W] }); r.sell = 2450;
  const put = r.core.store.put; r.core.store.put = async (k, v) => { if (k === "events") throw Error("full"); return put(k, v); };
  await r.go(); r.core.store.put = put; await r.go(); assert.equal(r.pushed, 1);
});
test("前からの「もう知らせた」見張りは、入れ替わってもPCに出し直さない。知らせは100件まで", async () => {
  const r = rig(); r.m.set("watches", [{ ...W, hit: 1 }]); r.sell = 2450; await r.go(); assert.equal((await r.api("GET", "/pc"))[1].events.length, 0);
  for (let k = 0; k < 105; k++) { r.sell = 2000; await r.go(); r.sell = 2450; await r.go(); }
  const p = (await r.api("GET", "/pc"))[1]; assert.equal(p.events.length, 100); assert.equal(p.seq, 105); assert.equal(p.events.at(-1).n, 105);
});
test("PCは1件ずつ変え、ほかの見張りと「もう知らせた」の印を消さない", async () => {
  const r = rig(); await r.api("PUT", "/watches", { watches: [W] }); r.sell = 2450; await r.go(); assert.equal(r.pushed, 1);
  const two = { ...W, id: 2, t: 3000 }; assert.equal((await r.api("PUT", "/watch", two))[1].watches.length, 2);
  assert.deepEqual((await r.api("PUT", "/watch", { ...two, t: 3100 }))[1].watches.map((w) => [w.id, w.t, w.hit]), [[1, 2400, 1], [2, 3100, 0]]);
  for (const b of [null, {}, { ...two, sd: "x" }, { ...two, t: -1 }]) assert.equal((await r.api("PUT", "/watch", b))[0], 400);
  assert.deepEqual((await r.api("POST", "/watch/delete", { id: 2 }))[1].watches.map((w) => w.id), [1]);
  await r.go(); assert.equal(r.pushed, 1); assert.equal((await r.api("GET", "/pc"))[1].seq, 1);
});
test("記録があれば見張り0件でも読む。間隔は同じ。記録の失敗で通知は止まらない", async () => {
  const r = rig({ history: { record() { throw Error("disk"); }, since: () => null } });
  assert.equal(await r.go(), "read"); assert.equal(await r.go(60), "skip"); assert.equal(r.reads, 1);
  await r.api("PUT", "/watches", { watches: [W] }); r.sell = 2450; assert.equal(await r.go(), "read"); assert.equal(r.pushed, 1); assert.equal(r.m.get("status").fails, 0);
});
test("記録は値段の更新時刻で分かれ、1時間ごとに残り、読み戻せる", () => {
  const h = new History(db(), NAMES), name = NAMES[W.i]; let now = T0 - (T0 % 86400) + 6 * 3600;   // 日本時間の15時
  const first = now, tick = (v, q) => h.record({ sell: { [W.s]: { [W.i]: [v, now - 120, q] } }, buy: { 83000001: { 84700003: [v / 2, now - 120] } } }, now);
  for (let k = 0; k < 36; k++) { now = first + k * 300; tick(1000 + k + 0.25, 100 + k); }
  const r = h.read({ name, days: 1 }, now), row = r.days[0].rows.find((x) => x.sd === "sell"), got = row.p.filter((x) => x !== null);
  assert.equal(r.days.length, 1); assert.equal(got.length, 3); assert.equal(row.s, W.s); assert.equal(row.i, W.i);
  assert.ok(got.every((x) => x % 1 === 0.25)); assert.deepEqual(row.q.filter(Boolean).map((q) => q - 100), got.map((v) => Math.floor(v) - 1000));
  assert.equal(r.days[0].rows.find((x) => x.sd === "buy").q.filter(Boolean).length, 0);
  assert.equal(h.read({ name, days: 1, sd: "sell", s: W.s }, now).days[0].rows.length, 1); assert.equal(h.read({ name: "ない品" }, now).days.length, 0);
  assert.equal(h.since(), dayOf(now)); assert.equal(hourOf(first), 15);
});
test("本物と同じ規模で3日動かしても、書く行は1日1万行に届かない。古い日は消える", () => {
  const sql = db(), h = new History(sql, NAMES), ids = Object.keys(NAMES), ST = Array.from({ length: 20 }, (_, k) => String(83000001 + k));
  const all = Array.from({ length: 4700 }, (_, k) => [ST[k % 20], ids[(k * 7) % ids.length], k % 6 ? "sell" : "buy"]);
  const at = (now) => { const o = { sell: {}, buy: {} }; for (const [s, i, sd] of all) { const off = (Number(s) % 20) * 170, ti = now - ((now - off) % 3600); (o[sd][s] ??= {})[i] = [100 + ((ti / 3600 + Number(i)) % 900), ti, 100]; } return o; };
  const day0 = T0 - ((T0 + 9 * 3600) % 86400); let most = 0; const days = [];
  for (let d = 0; d < 3; d++) { const w = sql.writes; for (let k = 0; k < 288; k++) { const now = day0 + d * 86400 + k * 300 + 60, n = h.record(at(now), now); most = Math.max(most, n); } days.push(sql.writes - w); }
  console.log("1日に書いた行", days, "1回の最大", most);
  assert.ok(Math.max(...days) < 10000); assert.ok(most <= MAX_ROWS);
  let rows = 0;   // 真ん中の日は、どの商品も24時間そろう（日またぎで取りこぼさない）
  for (const name of new Set(Object.values(NAMES))) for (const x of h.read({ name, days: 2 }, day0 + 3 * 86400 - 60).days[0]?.rows ?? []) { rows++; assert.ok(x.p.every((v) => v !== null), name); }
  assert.equal(rows, new Set(all.map((x) => x.join())).size);
  h.record({ sell: {}, buy: {} }, day0 + (KEEP + 1) * 86400 + 60); assert.equal(h.since(), dayOf(day0) + 2);
});
test("おかしな規模でも、1回に書く行は上限まで。知らない商品は1行にまとめる", () => {
  const items = Object.fromEntries(Array.from({ length: 3000 }, (_, k) => [String(k + 1), `品${k}`])), h = new History(db(), items);
  assert.equal(h.record({ sell: { 1: Object.fromEntries(Object.keys(items).map((i) => [i, [5, T0, 100]])) } }, T0), MAX_ROWS);
  const g = new History(db(), {}); let n = 0; for (let k = 0; k < PARTS; k++) n += g.record({ sell: { 1: { 1: [5, T0], 2: [6, T0], constructor: [7, T0] } } }, T0 + k * 300); assert.equal(n, 1);
});

const K = { app: "a".repeat(64), pc: "b".repeat(64), admin: "c".repeat(64), own: "d".repeat(64) };
const ENV = { APP_KEY: K.app, PC_KEY: K.pc, ADMIN_KEY: K.admin }, who = async (k, reg = "", env = ENV) => (await whoIs("GET", "/state", k && `Bearer ${k}`, env, async () => ({ phone: reg, pcs: [] }))).role;
test("鍵ごとに、できることが違う", async () => {
  const reg = await digest(K.own);
  assert.deepEqual([await who(K.app), await who(K.pc), await who(K.admin), await who(K.own)], ["app", "pc", "admin", null]);
  assert.deepEqual([await who(K.app, reg), await who(K.own, reg)], ["old", "phone"]);
  for (const bad of [undefined, "", "x", "e".repeat(64), K.app.toUpperCase()]) assert.equal(await who(bad, reg), null);
  for (const env of [{}, { APP_KEY: "" }]) assert.equal(await who(K.app, "", env), null);
  assert.ok(may("old", "GET", "/update")); for (const [m, p] of [["GET", "/state"], ["PUT", "/watches"], ["PUT", "/token"], ["PUT", "/key"], ["GET", "/pc"]]) assert.ok(!may("old", m, p));
  for (const p of ["/token", "/watches", "/key"]) assert.ok(!may("pc", "PUT", p)); assert.ok(may("pc", "PUT", "/watch")); assert.ok(!may("pc", "POST", "/key/reset")); assert.ok(!may(null, "GET", "/state"));
});
test("スマホの鍵の登録は、開いている間に1回だけ。やり直しもできる", async () => {
  const shut = rig(); assert.equal((await shut.api("PUT", "/key", { key: K.own }))[0], 403);
  const r = rig({ env: { KEY_OPEN: "1" } }), put = async (key) => (await r.api("PUT", "/key", { key }))[0];
  assert.deepEqual([await put("x"), await put(K.own), await put(K.own), await put(K.pc)], [400, 200, 200, 409]);
  assert.equal(r.m.get("phoneKey"), await digest(K.own)); assert.ok(!JSON.stringify([...r.m]).includes(K.own));
  await r.api("POST", "/key/reset"); assert.equal(await put(K.pc), 200);
});
