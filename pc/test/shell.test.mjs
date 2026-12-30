import test from "node:test";
import assert from "node:assert/strict";
import { AGAIN, cleanCode, cleanGo, cleanLink, cleanSet, cleanUrl, letters, loud, pickLetter, spot } from "../src/shell.js";
const names = { items: { 1: "コハク", 2: "金箔酒" }, stations: { 10: "A駅", 11: "B駅" } }, K = "ab".repeat(32), T = 1_800_000_000;
test("設定は知っている形だけ受け取る", () => assert.deepEqual(cleanSet({ notif: false, widget: "x", off: ["10", "10", "99", 3], bad: 1, good: "コハク" }, names.stations), { notif: false, off: ["10"], good: "コハク" }));
test("このPCでは知らせない見張りは、番号の形だけを覚え、その見張りの知らせだけを除く", () => {
  assert.deepEqual(cleanSet({ mute: [5, 5, "6", -1, 1.5, null, 7] }, names.stations).mute, [5, 7]); assert.equal(cleanSet({ mute: Array.from({ length: 300 }, (_, k) => k + 1) }, names.stations).mute.length, 200); assert.ok(!("mute" in cleanSet({ mute: "5" }, names.stations)));
  assert.deepEqual(loud([{ id: 5 }, { id: 6 }], [5]).map((e) => e.id), [6]); assert.equal(loud([{ id: 5 }], []).length, 1);
});
test("打った番号の形", () => { for (const x of ["012345", "012 345", " ０１２　３４５ ", "012-345"]) assert.equal(cleanCode(x), "012345", x); for (const x of ["", "12345", "1234567", "12345a", null, undefined]) assert.equal(cleanCode(x), null); assert.deepEqual(cleanUrl("watch.example.test"), { url: "https://watch.example.test" }); });
test("住所と鍵の形", () => {
  assert.deepEqual(cleanLink(" watch.example.test/x ", K + "\n"), { url: "https://watch.example.test", key: K });
  for (const u of ["http://watch.example.test", "", "https://a:b@watch.example.test", "file:///c:/x", "http://127.0.0.1:1"]) assert.ok(cleanLink(u, K).error, u);
  assert.equal(cleanLink("http://127.0.0.1:1", K, true).url, "http://127.0.0.1:1"); assert.ok(cleanLink("https://watch.example.test", "short").error);
});
test("通知の文。多い時と留守の間はまとめる", () => {
  const e = { i: "1", s: "10", sd: "sell", op: "ge", t: 1000, v: 1200 };
  assert.deepEqual(letters([e], names), [{ title: "コハクが届いた", body: "A駅で 1,200。目標は 1,000 以上", go: "map/コハク" }]); assert.match(letters([{ ...e, u: "pct", t: 110, q: 113 }], names)[0].body, /（113%）。目標は 110% 以上/);
  assert.equal(letters([e, e, e], names).length, 3); assert.equal(letters([e, e], names, true)[0].title, "留守の間に2件が届いた"); assert.equal(letters([e, e, e, e], names).length, 1); assert.deepEqual(letters([], names), []);
});
test("「どこかの駅」の通知は、駅の名前と値段を並べる。4駅からは数にする", () => {
  const e = { i: "1", s: "10", sd: "sell", op: "ge", t: 1000, v: 1200, any: 1, more: [] }, m = (k) => Array.from({ length: k }, (_, j) => ["11", 1100 - j]);
  assert.deepEqual(letters([e], names)[0], { title: "コハクが届いた", body: "A駅で 1,200。目標は 1,000 以上", go: "map/コハク" });
  assert.deepEqual([letters([{ ...e, more: m(1) }], names)[0].title, letters([{ ...e, more: m(1) }], names)[0].body], ["コハクが2つの駅で届いた", "A駅で 1,200、B駅で 1,100。目標は 1,000 以上"]);
  assert.match(letters([{ ...e, more: m(4) }], names)[0].body, /B駅で 1,099、ほか2駅。目標/); assert.match(letters([{ ...e, u: "pct", t: 110, q: 120, more: [["11", 1100, 112]] }], names)[0].body, /A駅で 1,200（120%）、B駅で 1,100（112%）。目標は 110% 以上/);
  assert.match(letters([e, { ...e, more: m(2) }], names, true)[0].body, /コハク 1,200（A駅 ほか2駅）/);
});
test("PICKUPの通知は同じ商品で6時間に1回", () => {
  const p = { sell: { 10: { 1: [100, T, 130] } } }, a = pickLetter(p, names, [], {}, T); assert.match(a.letter.body, /コハク/); assert.equal(pickLetter(p, names, [], a.told, T + 60).letter, null);
  p.sell[10][1][1] = T + AGAIN; assert.ok(pickLetter(p, names, [], a.told, T + AGAIN).letter); assert.equal(pickLetter(p, names, ["10"], {}, T).letter, null);
});
test("小窓は、覚えた場所が画面の外なら右下へ", () => {
  const m = { x: 0, y: 0, width: 1920, height: 1040 }; assert.deepEqual(spot({ x: 100, y: 50 }, [m], m, 340, 136), { x: 100, y: 50 }); assert.deepEqual(spot({ x: 2500, y: 50 }, [m], m, 340, 136), { x: 1564, y: 888 }); assert.deepEqual(spot(null, [m], m, 340, 136), { x: 1564, y: 888 });
});
test("行き先", () => { assert.equal(cleanGo("map/コハク"), "map/コハク"); assert.equal(cleanGo("http://x"), "watch"); assert.equal(cleanGo(null), "watch"); });
