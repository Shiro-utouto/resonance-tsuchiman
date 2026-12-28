// 値段はすべてテスト用に作ったもの。
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { compact, evaluate, mergeWatches } from "../src/logic.js";
import { Core, release } from "../src/core.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: "a@example.test", project_id: "demo", token_uri: "https://token.test/", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
const T0 = 1_800_000_000;
const trade = (sell, buy, ti) => ({ stations: [{ stationId: "83000006", buyItems: [{ itemId: "84700003", price: sell, ti }], sellItems: [{ itemId: "84700010", price: buy, ti }] }] });
const W = { id: 1, i: "84700003", s: "83000006", sd: "sell", op: "ge", t: 2400, on: 1 };

function rig(over = {}) {
  const r = { now: T0, m: new Map(), reads: 0, pushes: [], sell: 2000, buy: 900, answer: null, push: null, auths: 0 };
  const fetcher = async (u, o) => {
    if (u === "https://token.test/") {
      r.auths++;
      const [h, p, s] = new URLSearchParams(o.body).get("assertion").split(".");
      assert.ok(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url")));
      return Response.json({ access_token: "tok", expires_in: 3600 });
    }
    if (u.startsWith("https://fcm.googleapis.com/v1/projects/demo/")) {
      if (r.push) return r.push();
      r.pushes.push(JSON.parse(o.body).message); return Response.json({ name: "x" });
    }
    assert.equal(u, "https://trade.test/"); r.reads++;
    if (r.answer) return r.answer();
    return Response.json(trade(r.sell, r.buy, r.now - 60));
  };
  const store = { get: async (k) => structuredClone(r.m.get(k)), put: async (k, v) => void r.m.set(k, structuredClone(v)) };
  r.core = new Core(store, { TRADE_URL: "https://trade.test/", FIREBASE_SERVICE_ACCOUNT: SA, ...over }, fetcher, () => r.now);
  r.go = async (sec = 300) => { r.now += sec; return r.core.tick(); };
  r.set = (w) => r.core.api("PUT", "/watches", { watches: w });
  r.token = () => r.core.api("PUT", "/token", { token: "d".repeat(40) });
  return r;
}

test("買う値段は sellItems、売る値段は buyItems から取る", () => {
  const p = compact(trade(2000, 900, T0), T0);
  assert.equal(p.sell["83000006"]["84700003"][0], 2000);
  assert.equal(p.buy["83000006"]["84700010"][0], 900);
});
test("古すぎる値段、0、欠けた値は使わない", () => {
  assert.throws(() => compact(trade(2000, 900, T0 - 7 * 3600), T0), /empty/);
  const b = trade(0, 900, T0); b.stations.push(null, { stationId: "x" }, { stationId: "83000001", buyItems: [null, { itemId: "1" }] });
  const p = compact(b, T0); assert.deepEqual(p.sell, {});
  for (const bad of [null, {}, { stations: [] }, { stations: {} }, { error: "x" }]) assert.throws(() => compact(bad, T0), /empty/);
});
test("以上・以下のちょうどの値で届く", () => {
  const p = { sell: { 8: { 1: [100, T0] } } }, w = { id: 1, i: "1", s: "8", sd: "sell", t: 100, on: 1 };
  for (const op of ["ge", "le"]) assert.equal(evaluate([{ ...w, op }], p, T0).hits.length, 1);
  assert.equal(evaluate([{ ...w, op: "ge", t: 101 }], p, T0).hits.length, 0);
  assert.equal(evaluate([{ ...w, op: "le", t: 99 }], p, T0).hits.length, 0);
});
test("届いたら1回だけ知らせ、外れてまた届いたら知らせる", async () => {
  const r = rig(); await r.token(); await r.set([W]);
  await r.go(); assert.equal(r.pushes.length, 0);
  r.sell = 2450; await r.go(); await r.go(); await r.go(); assert.equal(r.pushes.length, 1);
  assert.deepEqual({ ...r.pushes[0].data, at: 0 }, { kind: "hit", id: "1", i: "84700003", s: "83000006", sd: "sell", op: "ge", t: "2400", v: "2450", at: 0 });
  assert.equal(r.pushes[0].android.priority, "HIGH");
  r.sell = 2300; await r.go(); r.sell = 2400; await r.go(); assert.equal(r.pushes.length, 2);
  assert.equal((await r.core.api("GET", "/state"))[1].log.length, 2);
  assert.equal(r.auths, 1);
});
test("5分に1回より多く読まない", async () => {
  const r = rig(); await r.set([W]);
  await r.go(); for (let i = 0; i < 4; i++) { assert.equal(await r.go(60), "skip"); await r.core.api("GET", "/prices"); await r.core.api("POST", "/retry"); }
  assert.equal(r.reads, 1); await r.go(60); assert.equal(r.reads, 2);
});
test("見張りがない、または全部休みなら読まない", async () => {
  const r = rig(); assert.equal(await r.go(), "idle"); await r.set([{ ...W, on: 0 }]); assert.equal(await r.go(), "idle"); assert.equal(r.reads, 0);
});
test("失敗や空の答えでは前の値段と状態を残し、1時間で1回だけ知らせる", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2450; await r.go(); assert.equal(r.pushes.length, 1);
  const bad = [() => new Response("x", { status: 500 }), () => new Response("<html>"), () => Response.json({ stations: [] }), () => { throw new Error("net"); }];
  for (let i = 0; i < 20; i++) { r.answer = bad[i % 4]; assert.equal(await r.go(), "failed"); }
  assert.equal(r.pushes.length, 2); assert.equal(r.pushes[1].data.kind, "trouble");
  r.answer = null; await r.go(); assert.equal(r.pushes.length, 2);
  assert.equal(r.m.get("status").fails, 0);
});
test("断られたら止まり、押し直すまで読まない", async () => {
  const r = rig(); await r.token(); await r.set([W]);
  r.answer = () => new Response("no", { status: 403 });
  assert.equal(await r.go(), "refused"); for (let i = 0; i < 5; i++) assert.equal(await r.go(), "skip");
  assert.equal(r.reads, 1); assert.equal(r.pushes.length, 1);
  r.answer = null; await r.core.api("POST", "/retry"); assert.equal(r.reads, 2); assert.equal(r.m.get("status").refused, undefined);
});
test("送れなかった知らせは次の回にもう一度送る", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2450;
  r.push = () => new Response("busy", { status: 503 }); await r.go(); r.push = null; await r.go(); await r.go();
  assert.equal(r.pushes.length, 1);
});
test("端末の登録が切れたら消し、登録し直すと届く", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2450;
  r.push = () => new Response('{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 }); await r.go();
  assert.equal((await r.core.api("GET", "/state"))[1].device, false);
  r.push = null; await r.token(); await r.go(); assert.equal(r.pushes.length, 1);
});
test("その商品だけ値段が消えても、もう一度は知らせない", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2450; await r.go();
  r.answer = () => Response.json({ stations: [{ stationId: "83000001", buyItems: [{ itemId: "1", price: 5, ti: r.now }] }] }); await r.go();
  r.answer = null; await r.go(); assert.equal(r.pushes.length, 1);
});
test("もう届いている条件を加えると、すぐ知らせる。保存し直しでは繰り返さない", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2100; await r.go();
  const w2 = { ...W, id: 2, t: 2000 }; await r.set([W, w2]); assert.equal(r.pushes.length, 1); await r.set([W, w2]); assert.equal(r.pushes.length, 1);
  await r.set([W, { ...w2, t: 2050 }]); assert.equal(r.pushes.length, 2);
});
test("おかしな見張りは受け取らない", () => {
  for (const x of [null, {}, [{ ...W, i: "a" }], [{ ...W, t: -1 }], [{ ...W, sd: "x" }], [W, W], Array.from({ length: 51 }, (_, k) => ({ ...W, id: k + 1 }))]) assert.equal(mergeWatches(x, []), null);
  assert.equal(mergeWatches([{ ...W, hit: 1 }], [])[0].hit, 0);
});
test("Firebaseの鍵がなくても落ちない", async () => {
  const r = rig({ FIREBASE_SERVICE_ACCOUNT: undefined }); await r.token(); await r.set([W]); r.sell = 2450; assert.equal(await r.go(), "read");
  assert.equal((await r.core.api("POST", "/test"))[1].result, "failed");
});
test("試しの通知は見本の中身で届き、記録と見張りの印を変えない", async () => {
  const r = rig(); await r.token(); await r.set([W]); r.sell = 2450; await r.go(); r.sell = 2000; await r.go();
  const keys = ["watches", "log", "prices", "status"], before = structuredClone(keys.map((k) => r.m.get(k))), reads = r.reads;
  const x = { i: "84700003", s: "83000006", sd: "sell", op: "ge", t: 2400, v: 2448 };
  assert.deepEqual(await r.core.api("POST", "/test", x), [200, { result: "sent" }]);
  assert.deepEqual(r.pushes.at(-1).data, { kind: "test", i: x.i, s: x.s, sd: "sell", op: "ge", t: "2400", v: "2448" });
  // 0.4 までのアプリは中身を渡さない。おかしな中身も載せない
  for (const b of [undefined, null, {}, [], { ...x, i: "<b>" }, { ...x, sd: "x" }, { ...x, v: "a" }, { ...x, t: -1 }]) {
    assert.deepEqual(await r.core.api("POST", "/test", b), [200, { result: "sent" }]); assert.deepEqual(r.pushes.at(-1).data, { kind: "test" });
  }
  assert.deepEqual(keys.map((k) => r.m.get(k)), before); assert.equal(r.reads, reads);
  r.sell = 2450; await r.go(); assert.equal(r.pushes.at(-1).data.kind, "hit");   // 本物の知らせは、このあとも届く
});
test("新しい版は、登録のある端末に1回だけ伝える", async () => {
  const v = { APP_CODE: "3", APP_SIZE: "10", APP_SHA256: "a".repeat(64) };
  assert.deepEqual(release(v), { code: 3, name: "0.3", size: 10, sha256: "a".repeat(64) });
  for (const x of [{}, { ...v, APP_CODE: "x" }, { ...v, APP_SHA256: "z" }, { ...v, APP_SIZE: "0" }]) assert.equal(release(x), null);
  const r = rig(v); await r.core.announce(); assert.equal(r.pushes.length, 0);
  await r.token(); r.push = () => new Response("busy", { status: 503 }); await r.core.announce(); r.push = null;
  await r.core.announce(); await r.core.announce(); assert.equal(r.pushes.length, 1);
  assert.deepEqual(r.pushes[0].data, { kind: "update", code: "3", name: "0.3" });
  r.core.env.APP_CODE = "4"; await r.core.announce(); await r.core.announce(); assert.equal(r.pushes.length, 2);
  const none = rig(); await none.token(); await none.core.announce(); assert.equal(none.pushes.length, 0);
});
test("パーセントは quota の100倍を丸めた数。分からなければ付けない", () => {
  const at = (quota) => compact({ stations: [{ stationId: "8", buyItems: [{ itemId: "1", price: 100, ti: T0, quota }], sellItems: [{ itemId: "2", price: 50, ti: T0, quota }] }] }, T0);
  assert.deepEqual(at(1.16), { sell: { 8: { 1: [100, T0, 116] } }, buy: { 8: { 2: [50, T0, 116] } } });
  assert.equal(at(1.005 + 0.0001).sell[8][1][2], 101);
  for (const q of [undefined, null, 0, -1, "x", NaN]) assert.deepEqual(at(q).sell[8][1], [100, T0]);
});
test("パーセントの目標は、値段でなくパーセントで届く", async () => {
  const r = rig(); await r.token(); const w = { ...W, t: 120, u: "pct" }; await r.set([w]);
  let quota = 1.19; r.answer = () => Response.json({ stations: [{ stationId: W.s, buyItems: [{ itemId: W.i, price: 2067, ti: r.now, quota }] }] });
  await r.go(); assert.equal(r.pushes.length, 0);          // 値段は120を超えているが、119%なので知らせない
  quota = 1.2; await r.go(); await r.go(); assert.equal(r.pushes.length, 1);
  assert.deepEqual({ ...r.pushes[0].data, at: 0 }, { kind: "hit", id: "1", i: W.i, s: W.s, sd: "sell", op: "ge", t: "120", v: "2067", u: "pct", q: "120", at: 0 });
  assert.equal(r.m.get("log")[0].q, 120);
  quota = undefined; await r.go(); quota = 1.3; await r.go(); assert.equal(r.pushes.length, 1);   // 分からない間は前の状態のまま
  quota = 1; await r.go(); quota = 1.2; await r.go(); assert.equal(r.pushes.length, 2);
  await r.set([{ ...w, op: "le", t: 110 }]); quota = 1.1; await r.go(); assert.equal(r.pushes.length, 3);
});
test("値段の目標は、パーセントの有無で変わらない。0.5までの見張りもそのまま", () => {
  assert.deepEqual(mergeWatches([W], []), [{ ...W, hit: 0 }]); assert.deepEqual(mergeWatches([{ ...W, u: "" }], []), [{ ...W, hit: 0 }]);
  assert.equal(mergeWatches([W], [{ ...W, hit: 1 }])[0].hit, 1);                    // 入れ替わっても、知らせ直さない
  assert.equal(mergeWatches([{ ...W, t: 120, u: "pct" }], [{ ...W, t: 120, hit: 1 }])[0].hit, 0);   // 決め方を変えたら新しい目標
  for (const x of [{ u: "x", t: 120 }, { u: "pct", t: 1000 }, { u: "pct", t: 1.5 }, { u: "pct", t: 0 }]) assert.equal(mergeWatches([{ ...W, ...x }], []), null);
  for (const p of [[2400, T0], [2400, T0, 50]]) assert.deepEqual(evaluate([{ ...W, hit: 0 }], { sell: { [W.s]: { [W.i]: p } } }, T0).hits, [{ id: 1, i: W.i, s: W.s, sd: "sell", op: "ge", t: 2400, v: 2400, ti: T0 }]);
});
test("試しの通知はパーセントの見本でも届く", async () => {
  const r = rig(); await r.token(); const x = { i: W.i, s: W.s, sd: "sell", op: "ge", t: 120, v: 2100, u: "pct", q: 122 };
  await r.core.api("POST", "/test", x); assert.deepEqual(r.pushes.at(-1).data, { kind: "test", i: x.i, s: x.s, sd: "sell", op: "ge", t: "120", v: "2100", u: "pct", q: "122" });
  await r.core.api("POST", "/test", { ...x, q: undefined }); assert.deepEqual(r.pushes.at(-1).data, { kind: "test" });
});
