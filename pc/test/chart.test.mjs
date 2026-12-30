import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { cut, near, path, peak, place, points, scale, stats, ticks, times } from "../src/chart.js";
import { cleanAsk } from "../src/shell.js";
import { History, dayOf } from "../../watcher/src/history.js";
const D = 20800, T0 = D * 86400 - 9 * 3600, H = 3600, me = { i: "1", s: "10", sd: "sell" };       // T0 は、日本時間の0時
const row = (o, x = {}) => ({ ...me, p: Array.from({ length: 24 }, (_, h) => o[h] ?? null), q: Array.from({ length: 24 }, (_, h) => (o[h] ? 100 + h : null)), ...x });
test("記録を時刻の順に並べ、同じ品、駅、向きだけを使う。いまの値段を最後に足す", () => {
  const h = { days: [{ day: D, rows: [row({ 0: 5, 2: 7, 3: 9 }), row({ 1: 99 }, { i: "2" }), row({ 1: 98 }, { s: "11" }), row({ 1: 97 }, { sd: "buy" })] }, { day: D - 1, rows: [row({ 23: 4 })] }] };
  const end = T0 + 3 * H + 1200, l = points(h, me, { v: 8, q: 120, ti: end - 60 }, end);
  assert.deepEqual(l.map((p) => [(p.t - T0) / H, p.v]), [[-0.5, 4], [0.5, 5], [2.5, 7], [(end - 60 - T0) / H, 8]]); assert.ok(l.at(-1).live);      // 3時台の記録は、いまの値段に替わる
  assert.deepEqual(points(h, { ...me, u: "pct" }, null, end).map((p) => p.v), [123, 100, 102, 103]); assert.ok(points(h, me, null, end).every((p) => p.t <= end));
  assert.deepEqual(points(null, me, null, end), []); assert.equal(points(null, me, { v: 8, q: null, ti: end }, end).length, 1); assert.equal(points(null, { ...me, u: "pct" }, { v: 8, q: null, ti: end }, end).length, 0);
});
test("「どこかの駅」の線は、時間ごとに全部の駅の一番", () => {
  const h = { days: [{ day: D, rows: [row({ 0: 5, 2: 7 }), row({ 0: 9, 1: 3 }, { i: "2", s: "11" }), row({ 1: 99 }, { sd: "buy" })] }] }, end = T0 + 6 * H, x = { ...me, s: "0" };
  assert.deepEqual(points(h, { ...x, op: "ge" }, null, end).map((p) => p.v), [9, 3, 7]); assert.deepEqual(points(h, { ...x, op: "le" }, null, end).map((p) => p.v), [5, 3, 7]); assert.deepEqual(points(h, { ...x, op: "ge" }, { v: 8, ti: end }, end).at(-1).v, 8);
});
test("参考の値段：全部の駅と、番号の違う同じ品を合わせた、直近7日の一番。買うなら安い方", () => {
  const end = T0 + 12 * H + 1800, days = [{ day: D - 8, rows: [row({ 20: 999 })] }, { day: D - 7, rows: [row({ 11: 900, 13: 50 })] }, { day: D - 2, rows: [row({ 5: 70 }), row({ 6: 80 }, { i: "2", s: "11" }), row({ 7: 9999 }, { sd: "buy" }), row({ 8: 5 }, { sd: "buy", s: "12" })] }], h = { since: D - 100, days }, now = [{ s: "10", v: 60, ti: end - 60 }];
  assert.deepEqual(peak(h, "sell", now, end), { s: "11", t: T0 - 2 * 86400 + 6 * H, v: 80, kept: true, since: null });                      // 7日より前の 999 と 900 は使わない
  assert.deepEqual([peak(h, "buy", [], end).v, peak(h, "buy", [], end).s, peak(h, "buy", [{ s: "10", v: 4, ti: end }], end).live], [5, "12", true]);
  assert.deepEqual([peak(h, "sell", [{ s: "13", v: 80, ti: end }], end).s, peak(h, "sell", [{ s: "13", v: 80, ti: end }], end).live], ["13", true]);      // 同じ値段なら新しい方
  assert.equal(peak({ ...h, since: D - 2 }, "sell", now, end).since, T0 - 2 * 86400); assert.equal(peak({ ...h, since: D - 7 }, "sell", now, end).since, T0 - 7 * 86400); assert.equal(peak({ ...h, since: D - 8 }, "sell", now, end).since, null);
  assert.equal(peak({ since: null, days: [] }, "sell", now, end).kept, false); assert.equal(peak({ since: null, days: [] }, "sell", [], end), null); assert.equal(peak(null, "sell", [], end), null);
});
test("期間で切る。記録が足りない時は、ある分だけにして、そう伝える", () => {
  const end = T0, all = Array.from({ length: 24 * 40 }, (_, k) => ({ t: end - k * H, v: k })).reverse();
  for (const d of [1, 7, 30]) { const c = cut(all, d, end); assert.equal(c.pts.length, d * 24 + 1); assert.equal(c.from, end - d * 86400); assert.equal(c.short, false); }
  const few = all.slice(-36), m = cut(few, 30, end); assert.equal(m.pts.length, 36); assert.ok(m.short && end - m.from < 2 * 86400); assert.equal(cut(few, 1, end).short, false); assert.equal(end - cut(all.slice(-3), 7, end).from, 86400); assert.equal(cut([], 7, end).pts.length, 0);
});
test("最高、最安、いまの位置", () => {
  const p = (v, x) => ({ t: 0, v, ...x }), s = stats([p(10), p(30), p(20), p(25, { live: true })]); assert.deepEqual([s.hi.v, s.lo.v, s.now.v, s.pos], [30, 10, 25, 0.75]);
  assert.equal(stats([]), null); assert.equal(stats([p(5), p(5, { live: true })]).pos, null); assert.equal(stats([p(5), p(9)]).now, null);
  assert.deepEqual([null, 1, 0, 0.8, 0.5, 0.2].map(place), ["動きなし", "いちばん高い", "いちばん安い", "高い方", "まん中あたり", "安い方"]);
});
test("縦の範囲：近い目標は入れ、遠い目標は外に置いて値動きをつぶさない", () => {
  const p = [{ v: 100 }, { v: 110 }], a = scale(p, [115]); assert.ok(a.b > 115 && !Object.keys(a.out).length); const b = scale(p, [115, 900, 2]); assert.deepEqual(b.out, { 900: "up", 2: "down" }); assert.ok(b.b < 130 && b.a > 80);
  const f = scale([{ v: 50 }]); assert.ok(f.a < 50 && f.b > 50);
  for (const [x, y] of [[98, 112], [0.2, 0.9], [1200, 9800], [99.5, 100.5], [0, 7]]) { const t = ticks(x, y); assert.ok(t.length >= 1 && t.length <= 4 && t.every((v) => v >= x && v <= y), `${x}〜${y}: ${t}`); }
});
test("横の目盛りは多すぎず、日本時間で切れる", () => {
  for (const [d, max] of [[1, 5], [2, 5], [7, 8], [14, 8], [30, 7]]) { const t = times(T0 + 5000 - d * 86400, T0 + 5000); assert.ok(t.length >= 3 && t.length <= max, `${d}日 ${t.length}`); }
  assert.deepEqual(times(T0 - 86400, T0).map((x) => x.h), [0, 6, 12, 18, 0]); assert.ok(times(T0 - 86400, T0)[0].day);
});
test("線は、記録のない所で切る。1つだけの点も残す", () => {
  const id = (x) => x / H; assert.equal(path([{ t: 0, v: H }, { t: H, v: H }, { t: 6 * H, v: H }], id, id), "M0 1L1 1M6 1h0"); assert.equal(near([{ t: 0 }, { t: 10 }, { t: 20 }], 14), 1); assert.equal(near([], 1), -1);
});
test("見張り役の本物の記録から、そのまま読める", () => {
  const d = new DatabaseSync(":memory:"), sql = { exec(q, ...a) { const st = d.prepare(q), b = a.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x)); if (!/^SELECT/.test(q)) { st.run(...b); return { toArray: () => [] }; } const o = st.all(...b).map((x) => (x.data ? { ...x, data: x.data.buffer.slice(x.data.byteOffset, x.data.byteOffset + x.data.byteLength) } : x)); return { toArray: () => o }; } };
  const h = new History(sql, { 1: "コハク" }), end = T0 + 30 * H; for (let t = T0; t <= end; t += 300) h.record({ sell: { 10: { 1: [100 + Math.floor((t - T0) / H), t - 60, 90] } } }, t);
  const q = Object.fromEntries(new URLSearchParams(cleanAsk({ name: "コハク", s: "10", sd: "sell", days: 31 }))), l = points(h.read(q, end), me, null, end);
  assert.ok(l.length >= 30 && l.length <= 32, String(l.length)); assert.equal(dayOf(end), D + 1); for (let k = 1; k < l.length; k++) { assert.ok(l[k].t > l[k - 1].t && l[k].t - l[k - 1].t <= H && l[k].v >= l[k - 1].v); }
});
test("記録の頼み方は、正しい形だけ通す", () => {
  assert.equal(cleanAsk({ name: "A&days=9", s: "10", sd: "x", days: 999 }), "name=A%26days%3D9&s=10&sd=sell&days=31"); assert.equal(cleanAsk({ name: "コ", sd: "buy", days: 8 }), "name=%E3%82%B3&sd=buy&days=8"); for (const x of [null, {}, { name: "", s: "1" }, { name: "a", s: null }, { name: "a", s: "" }, { name: "a", s: "1/2" }, { name: "a".repeat(81), s: "1" }, { name: 5, s: "1" }]) assert.equal(cleanAsk(x), null);
});
