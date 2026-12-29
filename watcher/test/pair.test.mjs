// PCを番号で足す。鍵はすべてその場で作る試験用、値段は作ったもの
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Core } from "../src/core.js";
import { digest, may, whoIs } from "../src/auth.js";
import { LIFE, MAX_PCS, MISS, newCode, pairForm } from "../src/pair.js";
const T0 = 1_800_000_000, OLD = randomBytes(32).toString("hex"), PHONE = randomBytes(32).toString("hex"), W = { id: 1, i: "84700003", s: "83000006", sd: "sell", op: "ge", t: 2400, on: 1 };

function rig() {
  const r = { now: T0, m: new Map(), writes: 0, reads: [], pushed: 0, sell: 2000 }, env = { PC_KEY: OLD, KEY_OPEN: "1", TRADE_URL: "https://trade.test/" };
  const store = { get: async (k) => structuredClone(r.m.get(k)), put: async (k, v) => { r.writes++; r.m.set(k, structuredClone(v)); } };
  r.core = new Core(store, env, async () => { r.reads.push(r.now); return Response.json({ stations: [{ stationId: W.s, buyItems: [{ itemId: W.i, price: r.sell, ti: r.now - 60, quota: 1 }] }] }); }, () => r.now, { record: () => 0, since: () => null });
  r.core.fcm.send = async () => { r.pushed++; return "sent"; };
  // index.js と同じ順で、鍵を確かめてから頼む
  r.ask = async (key, m, p, b, q) => { const { role, me } = await whoIs(m, p, key ? `Bearer ${key}` : null, env, () => r.core.book()); return !role ? [401] : !may(role, m, p) ? [403] : r.core.api(m, p, b, q, me); };
  r.code = async (by = OLD) => (await r.ask(by, "POST", "/pcs/new"))[1].code;
  r.join = async (code, name = "居間", key = randomBytes(32).toString("hex")) => ({ key, st: (await r.ask(null, "POST", "/pair", { code, name, mark: await digest(key) }))[0] });
  return r;
}
const wrong = (c) => String((Number(c) + 1) % 1e6).padStart(6, "0");

test("番号で足したPCは、自分の鍵だけで同じ一覧を見て変えられる。残るのは指紋だけ", async () => {
  const r = rig(); await r.ask(OLD, "PUT", "/watch", W); const code = await r.code(); assert.match(code, /^[0-9]{6}$/);
  const a = await r.join(code); assert.equal(a.st, 200); assert.deepEqual((await r.ask(a.key, "GET", "/pc"))[1].watches.map((w) => w.id), [1]);
  await r.ask(a.key, "PUT", "/watch", { ...W, id: 2 }); assert.equal((await r.ask(OLD, "GET", "/pc"))[1].watches.length, 2);
  const kept = JSON.stringify([...r.m]); assert.ok(!kept.includes(a.key)); assert.ok(kept.includes(await digest(a.key))); assert.ok(!kept.includes(`"${code}"`));
  const l = (await r.ask(a.key, "GET", "/pcs"))[1]; assert.deepEqual(l.pcs.map((p) => [p.name, p.me]), [["", false], ["居間", true]]); assert.ok(!JSON.stringify(l).includes(await digest(a.key)));
});
test("番号は1回だけ、10分だけ。新しい番号を出すと前のものは使えない", async () => {
  const r = rig(); let c = await r.code(); assert.equal((await r.join(c)).st, 200); assert.equal((await r.join(c)).st, 403);
  c = await r.code(); r.now += LIFE - 1; assert.equal((await r.join(c)).st, 200);
  c = await r.code(); r.now += LIFE; const late = await r.join(c); assert.equal(late.st, 403); assert.equal((await r.ask(late.key, "GET", "/pc"))[0], 401);
  const a = await r.code(); let b = await r.code(); while (b === a) b = await r.code(); assert.equal((await r.join(a)).st, 403); assert.equal((await r.join(b)).st, 200);
});
test("当てずっぽうは5回まで。同時に来ても数え漏れず、番号がない間は何も書かない", async () => {
  const r = rig(), c = await r.code(); for (let k = 0; k < MISS - 1; k++) assert.equal((await r.join(wrong(c))).st, 403); assert.equal((await r.join(c)).st, 200);
  const d = await r.code(); for (let k = 0; k < MISS; k++) await r.join(wrong(d)); assert.equal((await r.ask(OLD, "GET", "/pcs"))[1].until, 0); assert.equal((await r.join(d)).st, 403);
  const w = r.writes; for (let k = 0; k < 200; k++) await r.join("123456"); assert.equal(r.writes, w);
});
test("番号の形と、出やすさ", () => {
  const m = "a".repeat(64); for (const b of [null, {}, { code: 123456, mark: m }, { code: "12345", mark: m }, { code: "123456" }, { code: "123456", mark: "A".repeat(64) }, { code: "123456\n", mark: m }, { code: "１２３４５６", mark: m }]) assert.equal(pairForm(b), null);
  assert.equal(pairForm({ code: "000001", mark: m, name: " a\u0000\n\u202eb " }).name, "a b"); assert.equal(pairForm({ code: "000001", mark: m }).name, "PC"); assert.equal([...pairForm({ code: "000001", mark: m, name: "𠮷".repeat(99) }).name].length, 40);
  const feed = [4294967295, 4294000000, 7]; assert.equal(newCode((a) => { a[0] = feed.shift(); }), "000007");
});
test("鍵なし、スマホ、配った鍵、外したPCには、番号を出せず一覧も見えない", async () => {
  const r = rig(); await r.core.api("PUT", "/key", { key: PHONE }); const a = await r.join(await r.code()), b = await r.join(await r.code(a.key), "寝室");
  for (const k of [null, PHONE, randomBytes(32).toString("hex")]) for (const [m, p] of [["GET", "/pcs"], ["POST", "/pcs/new"], ["POST", "/pcs/drop"]]) assert.ok([401, 403].includes((await r.ask(k, m, p, {}))[0]));
  for (const [m, p] of [["PUT", "/watches"], ["PUT", "/token"], ["PUT", "/key"], ["POST", "/key/reset"], ["GET", "/state"]]) assert.equal((await r.ask(a.key, m, p, {}))[0], 403);
  const id = (await r.ask(a.key, "GET", "/pcs"))[1].pcs.find((p) => p.name === "寝室").id, after = (await r.ask(a.key, "POST", "/pcs/drop", { id }))[1]; assert.equal(after.pcs.length, 2);
  assert.equal((await r.ask(b.key, "GET", "/pc"))[0], 401); assert.equal((await r.ask(b.key, "POST", "/pcs/new"))[0], 401); assert.equal((await r.ask(a.key, "GET", "/pc"))[0], 200);
  await r.ask(a.key, "POST", "/pcs/drop", { id: "key" }); assert.equal((await r.ask(OLD, "GET", "/pc"))[0], 200); assert.equal((await r.ask(PHONE, "GET", "/state"))[0], 200);
});
test("台数の上限。いっぱいなら番号を出さない", async () => { const r = rig(); for (let k = 0; k < MAX_PCS; k++) assert.equal((await r.join(await r.code())).st, 200); assert.equal((await r.ask(OLD, "POST", "/pcs/new"))[0], 409); });
test("PCが20台で1分ごとに聞いても、相場を読むのは5分に1回。知らせは全部のPCに残り、書く量は増えない", async () => {
  const r = rig(), all = [OLD]; for (let k = 0; k < MAX_PCS; k++) all.push((await r.join(await r.code())).key);
  await r.ask(OLD, "PUT", "/watch", W); r.reads = []; r.sell = 2500; r.now += 21 * 3600; r.writes = 0; let asked = 0;
  for (let min = 0; min < 60; min++) { r.now += 60; if (min % 5 === 0) await r.core.tick(); for (const k of all) { asked++; assert.equal((await r.ask(k, "GET", "/pc"))[0], 200); await r.ask(k, "GET", "/prices"); } }
  assert.equal(r.reads.length, 12); for (let k = 1; k < 12; k++) assert.ok(r.reads[k] - r.reads[k - 1] >= 280); assert.equal(r.pushed, 1);
  for (const k of all) assert.equal((await r.ask(k, "GET", "/pc", null, { after: "0" }))[1].events.length, 1);
  assert.ok(asked > 1200); assert.ok(r.writes <= 12 * 4 + 10 + MAX_PCS, String(r.writes));      // PCの分は、1台につき1日1回だけ
});
