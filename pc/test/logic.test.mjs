import test from "node:test";
import assert from "node:assert/strict";
import { best, fold, goods, nearest, notices, offers, phase, pickup, reel, sortWatches } from "../src/logic.js";
import { Feed } from "../src/feed.js";
const T = 1_800_000_000, items = { 1: "コハク", 2: "コハク", 3: "金箔酒", 4: "マラカイト" };
const prices = { sell: { 10: { 1: [100, T, 125, 1], 2: [130, T, 121, 0], 3: [50, T, 119] }, 11: { 1: [140, T, 124, 0], 4: [900, T, 131, 1] }, 12: { 1: [999, T - 7 * 3600, 190] } }, buy: { 10: { 1: [80, T, 90] }, 11: { 1: [70, T, 85] } } };
test("月の境目はスマホ版と同じ", () => {
  const w = { op: "ge", t: 100 }; assert.deepEqual([120, 100, 95, 94, 85, 84, null].map((v) => phase(w, v)), ["hit", "hit", "soon", "near", "near", "far", "none"]);
  assert.equal(phase({ op: "le", t: 100 }, 104), "soon"); assert.equal(phase({ op: "le", t: 100 }, 99), "hit");
});
test("駅ごとに1つ、有利な順。古い値段は使わない", () => {
  assert.deepEqual(offers(prices, items, "コハク", "sell", T).map((o) => [o.s, o.v]), [["11", 140], ["10", 130]]);
  assert.deepEqual(offers(prices, items, "コハク", "buy", T).map((o) => [o.s, o.v]), [["11", 70], ["10", 80]]);
  const l = offers(prices, items, "コハク", "sell", T); assert.equal(best(l, []).gap, 10); assert.equal(best(l, ["11"]).top.s, "10"); assert.equal(best(l, ["10", "11"]).top, null);
});
test("「どこかの駅」で、いま目標にいちばん近い駅", () => {
  const l = [{ s: "1", v: 100, q: 130 }, { s: "2", v: 120, q: null }, { s: "3", v: 90, q: 80 }]; assert.deepEqual([["ge"], ["le"], ["ge", "pct"], ["le", "pct"]].map(([op, u]) => nearest(l, { op, u }).s), ["2", "3", "1", "3"]); assert.equal(nearest([], { op: "ge" }), null); assert.equal(nearest([l[1]], { op: "ge", u: "pct" }), null);
});
test("PICKUP は120%以上だけ、同じ商品は1つ、行けない駅は除く", () => {
  assert.deepEqual(pickup(prices, items, [], T).map((p) => [p.name, p.s, p.q]), [["マラカイト", "11", 131], ["コハク", "11", 124]]);
  assert.deepEqual(pickup(prices, items, ["11"], T).map((p) => [p.name, p.s]), [["コハク", "10"]]); assert.deepEqual(pickup(null, items, [], T), []);
});
test("探す言葉はひらがなでもよい", () => { assert.ok(fold("コハク").includes(fold("こは"))); assert.equal(fold("Ｎｏ.7 Beer"), fold("no.7 beer")); assert.equal(goods(prices, items, "sell", T).length, 3); });
test("見張りは届いた、近い、休みの順", () => {
  const w = (id, v, on = 1) => ({ id, op: "ge", t: 100, on, p: v ? [v, T, 100] : null });
  assert.deepEqual(sortWatches([w(1, 50), w(2, 0), w(3, 97), w(4, 100, 0), w(5, 101), w(6, 90)]).map((x) => x.id), [5, 3, 6, 1, 2, 4]);
  const r = reel([w(1, 50), w(5, 101), w(4, 100, 0)], [{ name: "x" }]); assert.equal(r.hit.length, 1); assert.deepEqual(r.list.map((x) => x.kind), ["watch", "watch", "pick"]);
  const q = reel([w(1, 50), w(5, 101)], [], [5]); assert.equal(q.hit.length, 0); assert.equal(q.list.length, 2); assert.equal(reel([w(5, 101), w(6, 102)], [], [5]).hit[0].w.id, 6);      // このPCでは知らせない分は、赤くしない
});
test("お知らせは、PCの記録より前だけスマホの記録で補う", () => { assert.deepEqual(notices([{ n: 1, at: 50 }, { n: 2, at: 60 }], [{ at: 60 }, { at: 50 }, { at: 40 }]).map((x) => x.at), [60, 50, 40]); });
test("やり取り：値段は新しく読んだ時だけ、知らせは1回だけ、過去の分は知らせない", async () => {
  const st = { read: 1, seq: 2, ev: [{ n: 1, at: 1 }, { n: 2, at: 2 }] }, asked = [], told = []; let down = false;
  const call = async (m, p) => { asked.push(p.split("?")[0]); if (down) throw 0; if (p === "/prices") return [200, { prices }]; const a = Number(new URL(p, "http://x").searchParams.get("after")); return [200, { watches: [], log: [], status: { read: st.read }, device: true, now: T, seq: st.seq, events: st.ev.filter((e) => e.n > a), since: null }]; };
  const f = new Feed({ call, onEvents: (e) => told.push(e.map((x) => x.n)) });
  await f.poll(); await f.poll(); assert.equal(asked.filter((p) => p === "/prices").length, 1); assert.deepEqual(told, [[]]);
  st.read = 2; st.seq = 3; st.ev.push({ n: 3, at: 3 }); await f.poll(); await f.poll(); assert.equal(asked.filter((p) => p === "/prices").length, 2); assert.deepEqual(told, [[], [3]]); assert.equal(f.s.events.length, 3);
  down = true; assert.equal(await f.poll(), false); assert.equal(f.s.link, "down"); assert.ok(f.s.prices); down = false; await f.poll(); assert.equal(f.s.link, "ok");
  const g = new Feed({ call, after: 1, onEvents: (e) => told.push(e.map((x) => x.n)) }); await g.poll(); assert.deepEqual(told.at(-1), [2, 3]);   // 留守の間の分
});
