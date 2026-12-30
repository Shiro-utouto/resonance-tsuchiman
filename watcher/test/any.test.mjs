// 「どこかの駅」の見張り。値段はすべてテスト用に作ったもの。
import test from "node:test";
import assert from "node:assert/strict";
import { ANY, evaluate, mergeWatches } from "../src/logic.js";
import { Core } from "../src/core.js";

const T0 = 1_800_000_000, NAMES = { 11: "コハク", 12: "コハク", 13: "コハク", 20: "金箔酒" };       // 同じ商品名でも、駅ごとに番号が違う
const W = { id: 1, i: "11", s: ANY, sd: "sell", op: "ge", t: 100, on: 1 }, kin = (i) => Object.keys(NAMES).filter((k) => NAMES[k] === NAMES[i]);
function rig() {
  const r = { now: T0, m: new Map(), pushes: [], v: {}, fail: false }, store = { get: async (k) => structuredClone(r.m.get(k)), put: async (k, v) => void r.m.set(k, structuredClone(v)) };
  // v は {駅: {番号: 値段}}。基準は100なので、値段がそのままパーセントになる
  const trade = async () => Response.json({ stations: [{ stationId: "99", buyItems: [{ itemId: "20", price: 5, ti: r.now }] }, ...Object.entries(r.v).map(([s, o]) => ({ stationId: s, buyItems: Object.entries(o).map(([i, price]) => ({ itemId: i, price, ti: r.now, quota: price / 100 })) }))] });
  r.core = new Core(store, { TRADE_URL: "https://trade.test/" }, trade, () => r.now, null, NAMES);
  r.core.fcm.send = async (t, d) => { if (r.fail) return "failed"; r.pushes.push(d); return "sent"; };
  r.go = async (v) => { if (v) r.v = v; r.now += 300; assert.equal(await r.core.tick(), "read"); return r.pushes.splice(0).map((d) => [d.s, d.more ?? ""]); };
  r.api = (m, p, b, q, me) => r.core.api(m, p, b, q, me); r.phone = (l) => r.api("PUT", "/watches", { watches: l.map(({ id, i, s, sd, op, t, on, u }) => ({ id, i, s, sd, op, t, on, u })) });      // 0.7 と同じ8項目だけを送る
  r.events = async () => (await r.api("GET", "/pc"))[1].events; r.list = async () => (await r.api("GET", "/pc"))[1].watches; return r;
}

test("番号の違う同じ品をまとめて見て、同時に届いた駅は1つの知らせになる", async () => {
  const r = rig(); await r.phone([W]); assert.deepEqual(await r.go({ 1: { 11: 90 }, 2: { 12: 80 }, 3: { 20: 999 } }), []);
  assert.deepEqual(await r.go({ 1: { 11: 105 }, 2: { 12: 120 }, 3: { 13: 101, 20: 999 }, 4: { 11: 99 } }), [["2", "1:105,3:101"]]);
  const e = await r.events(); assert.equal(e.length, 1); assert.deepEqual([e[0].s, e[0].i, e[0].v, e[0].more], ["2", "12", 120, [["1", 105], ["3", 101]]]);
  assert.equal((await r.api("GET", "/state"))[1].log.length, 1);
});
test("届いたままの駅は繰り返さず、あとから届いた駅だけを知らせる。外れてまた届けば、また知らせる", async () => {
  const r = rig(); await r.phone([W]); assert.deepEqual(await r.go({ 1: { 11: 105 }, 2: { 12: 80 } }), [["1", ""]]);
  assert.deepEqual(await r.go(), []); assert.deepEqual(await r.go({ 1: { 11: 110 }, 2: { 12: 80 } }), []);
  assert.deepEqual(await r.go({ 1: { 11: 110 }, 2: { 12: 100 } }), [["2", ""]]); assert.deepEqual(await r.go(), []);
  assert.deepEqual(await r.go({ 1: { 11: 99 }, 2: { 12: 100 } }), []); assert.deepEqual(await r.go({ 1: { 11: 100 }, 2: { 12: 100 } }), [["1", ""]]);
  assert.deepEqual((await r.events()).map((e) => e.s), ["1", "2", "1"]);
});
test("値段が消えた駅は、前のまま。戻っても知らせ直さない", async () => {
  const r = rig(); await r.phone([W]); await r.go({ 1: { 11: 105 }, 2: { 12: 80 } }); assert.deepEqual(await r.go({ 2: { 12: 80 } }), []); assert.deepEqual(await r.go({ 1: { 11: 105 }, 2: { 12: 80 } }), []);
  assert.deepEqual(await r.go({}), []); assert.deepEqual(await r.go({ 1: { 11: 105 } }), []);
});
test("スマホに送れなければ、次の回に、その時届いている駅をまとめて送り直す。PCには1回だけ", async () => {
  const r = rig(); await r.phone([W]); r.fail = true; await r.go({ 1: { 11: 105 } }); await r.go({ 1: { 11: 105 }, 2: { 12: 130 } }); r.fail = false;
  assert.deepEqual(await r.go(), [["2", "1:105"]]); assert.deepEqual(await r.go(), []); assert.deepEqual((await r.events()).map((e) => e.s), ["1", "2"]);
});
test("安くなったら、と、パーセントでも同じ", async () => {
  const r = rig(); await r.phone([{ ...W, op: "le", t: 50 }, { ...W, id: 2, t: 120, u: "pct" }]);
  assert.deepEqual(await r.go({ 1: { 11: 45, 12: 60 }, 2: { 12: 40 }, 3: { 13: 125 } }), [["2", "1:45"], ["3", ""]]);
  assert.deepEqual(await r.go({ 1: { 11: 121 }, 2: { 12: 130 }, 3: { 13: 125 } }), [["2", "1:121:121"]]);
  const l = await r.list(); assert.deepEqual([l[0].p, l[0].ps], [[121, r.now, 121], "1"]); assert.deepEqual(l.map((w) => w.ps), ["1", "2"]);        // いちばん目標に近い駅
});
test("足した時にもう届いていれば、すぐ1回だけ知らせる。休ませて戻すと、また知らせる", async () => {
  const r = rig(); await r.phone([{ ...W, id: 9, i: "20", s: "99", t: 999 }]); await r.go({ 1: { 11: 105 }, 2: { 12: 106 } }); const old = (await r.list())[0];
  await r.api("PUT", "/watch", W); assert.deepEqual(r.pushes.splice(0).map((d) => [d.id, d.s, d.more]), [["1/2", "2", "1:105"]]); await r.api("PUT", "/watch", W); assert.equal(r.pushes.length, 0);
  await r.phone([old, W]); assert.equal(r.pushes.length, 0); await r.api("PUT", "/watch", { ...W, on: 0 }); await r.go(); await r.api("PUT", "/watch", W); assert.equal(r.pushes.length, 1);
});
test("0.7 のスマホが一覧を送り返しても、見張りも「知らせた駅」も残る", async () => {
  const r = rig(); await r.api("PUT", "/watch", W); await r.go({ 1: { 11: 105 } });
  const got = (await r.api("GET", "/state"))[1].watches; await r.phone(got); await r.phone([...got, { ...W, id: 5, s: "1", t: 500 }]);
  const l = await r.list(); assert.deepEqual(l.map((w) => [w.id, w.s]), [[1, ANY], [5, "1"]]); assert.deepEqual([l[0].hit, l[0].ev], [["1"], ["1"]]); assert.deepEqual(await r.go(), []);
});
test("PCで足したばかりの見張りは、まだ知らないスマホが一覧を送っても消えない。知っていて消したものは消える", async () => {
  const r = rig(), a = { ...W, id: 5, s: "1", t: 500 }; await r.phone([a]); await r.api("GET", "/state"); await r.api("PUT", "/watch", W);
  await r.phone([{ ...a, t: 600 }]); assert.deepEqual((await r.list()).map((w) => [w.id, w.t]), [[5, 600], [1, 100]]);
  await r.phone([{ ...a, t: 600 }]); assert.deepEqual((await r.list()).map((w) => w.id), [5]);
  await r.api("PUT", "/watch", W); await r.api("GET", "/state", null, {}, "admin"); await r.phone([a]); assert.equal((await r.list()).length, 2);      // 確かめ専用の鍵で読んでも、スマホが見たことにはならない
});
test("残した分を合わせても、50件を超えない", async () => {
  const r = rig(), many = Array.from({ length: 50 }, (_, k) => ({ ...W, id: k + 10, s: "1", t: 500 })); await r.phone(many.slice(0, 49)); await r.api("PUT", "/watch", W); const [st, b] = await r.phone(many); assert.equal(st, 200); assert.equal(b.watches.length, 50);
});
test("試しの通知は、「どこかの駅」のまま頼まれても、本当の駅で届く", async () => {
  const r = rig(); await r.phone([{ ...W, t: 500 }]); await r.go({ 1: { 11: 105 }, 2: { 12: 106 } }); await r.api("POST", "/test", { ...W, v: 102 }); assert.deepEqual([r.pushes[0].kind, r.pushes[0].s], ["test", "2"]);
  await r.api("POST", "/test", { ...W, i: "20", sd: "buy", v: 102 }); assert.deepEqual(r.pushes[1], { kind: "test" });
});
test("駅ごとの見張りは、いままでと同じ。表にない商品は、その番号だけで見る", () => {
  const p = { sell: { 1: { 11: [105, T0] }, 2: { 12: [200, T0], 77: [300, T0] } } }, one = { ...W, s: "1", hit: 0 };
  assert.deepEqual(evaluate([one], p, T0, kin).hits, [{ id: 1, i: "11", s: "1", sd: "sell", op: "ge", t: 100, v: 105, ti: T0 }]);
  assert.deepEqual(evaluate([{ ...W, i: "77", hit: 0 }], p, T0).hits.map((h) => [h.s, h.more]), [["2", []]]); assert.equal(mergeWatches([W], [])[0].s, ANY);
});
test("50件とも「どこかの駅」でも、計算は軽い", () => {
  const items = {}, sell = {}; for (let i = 0; i < 4700; i++) items[i + 1] = `品${i % 235}`; for (let s = 1; s <= 20; s++) { sell[s] = {}; for (let k = 0; k < 235; k++) sell[s][(s - 1) * 235 + k + 1] = [100 + (k * s) % 900, T0, 100]; }
  const core = new Core({}, {}, null, null, null, items), ws = Array.from({ length: 50 }, (_, k) => ({ ...W, id: k + 1, i: String(k + 1), t: 110 })); let r; for (let k = 0; k < 20; k++) r = evaluate(ws, { sell }, T0, core.kin);
  const t = performance.now(); r = evaluate(ws, { sell }, T0, core.kin); const ms = performance.now() - t, big = JSON.stringify(r.events).length; console.log("50件の判定", ms.toFixed(1), "ms、知らせの大きさ", big, "文字"); assert.ok(ms < 5); assert.ok(r.hits.length > 30);
  assert.ok(Math.max(...r.hits.map((h) => h.more.map((x) => x.join(":")).join(",").length)) < 1000);      // Firebaseに送れるのは4KBまで
});
