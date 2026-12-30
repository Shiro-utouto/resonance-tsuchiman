import { ANY, compact, evaluate, MAX_WATCHES, mergeWatches, placesOf, priceOf, READ_GAP, spread } from "./logic.js";
import { Fcm } from "./fcm.js";
import { digest, same } from "./auth.js";
import { idOf, LIFE, MAX_PCS, MISS, newCode, pairForm } from "./pair.js";

const REFUSED = [401, 403, 429, 451];   // 断られたら、Kenが押し直すまで読みに行かない
const EVENTS = 100;                     // PC用に残す知らせの数
const SEEN_GAP = 20 * 3600;             // PCが最後に来た時刻は、1日に1回ほどだけ書く
const QUIET_FAILS = 12;                 // 1時間続けて読めなければ、1回だけ知らせる

// いま配っているアプリの版。組み立てのときに wrangler deploy --var で渡される
export function release(env) {
  const code = Number(env.APP_CODE), size = Number(env.APP_SIZE), sha256 = String(env.APP_SHA256 ?? "");
  return code > 0 && size > 0 && /^[0-9a-f]{64}$/.test(sha256) ? { code, name: `0.${code}`, size, sha256 } : null;
}

// 試しの通知に載せる見本の中身。0.4 までのアプリは何も渡さないので、そのときは空のまま送る
function sampleOf(b) {
  const w = b && mergeWatches([{ ...b, id: 1, on: 1 }], [])?.[0], v = Number(b?.v), q = Number(b?.q);
  return w && v > 0 && v < 1e9 && (!w.u || q > 0 && q < 1e4) ? { i: w.i, s: w.s, sd: w.sd, op: w.op, t: w.t, v, ...(w.u ? { u: w.u, q } : {}) } : {};
}

export class Core {
  // store: get/put、fetcher: fetch、clock: 今の秒、history: 値段の記録（なければ残さない）、items: {商品の番号: 商品名}
  constructor(store, env, fetcher, clock, history = null, items = {}) {
    Object.assign(this, { store, env, fetch: fetcher, clock, history, items });
    this.same = new Map(); for (const [i, name] of Object.entries(items)) this.same.set(name, [...(this.same.get(name) ?? []), i]);
    this.fcm = new Fcm(env.FIREBASE_SERVICE_ACCOUNT, fetcher);
  }

  get = async (k, d) => (await this.store.get(k)) ?? d;
  kin = (i) => (Object.hasOwn(this.items, i) ? this.same.get(this.items[i]) : [i]);     // 同じ商品名の番号

  // 5分ごとに呼ばれる
  async tick() {
    const now = this.clock(), st = await this.get("status", {});
    if (st.refused || now - (st.tried ?? 0) < READ_GAP) return "skip";
    const watches = await this.get("watches", []);
    if (!this.history && !watches.some((w) => w.on)) return "idle";   // 記録も見張りもなければ読まない
    return this.read(now, st);
  }

  async read(now, st) {
    await this.store.put("status", { ...st, tried: now });   // 読む前に時刻を残し、途中で落ちても間隔を守る
    let why;
    try {
      const r = await this.fetch(this.env.TRADE_URL, { headers: { accept: "application/json", "user-agent": "kataribe-souba/1.0 (personal price alert; 1 read per 5 min)" }, redirect: "manual", signal: AbortSignal.timeout(20000) });
      if (!r.ok) why = `http ${r.status}`;
      if (REFUSED.includes(r.status)) {
        await this.store.put("status", { ...st, tried: now, refused: r.status, why });
        await this.push({ kind: "trouble", why: "refused" }, now);
        return "refused";
      }
      if (r.ok) {
        const prices = compact(await r.json(), now);
        await this.store.put("prices", prices);
        await this.store.put("status", { tried: now, read: now, fails: 0 });
        await this.check(prices, now);
        this.record(prices, now);
        return "read";
      }
      await r.body?.cancel?.();
    } catch (e) { why = e?.message === "empty" ? "empty" : "unreadable"; }
    const fails = (st.fails ?? 0) + 1;
    await this.store.put("status", { ...st, tried: now, fails, why });
    if (fails === QUIET_FAILS) await this.push({ kind: "trouble", why: "failing" }, now);
    return "failed";
  }

  // 記録は通知のあと。失敗しても、見張りと通知は続ける
  record(prices, now) {
    if (!this.history) return;
    try { console.log("記録", this.history.record(prices, now), "行"); } catch (e) { console.log("記録できない", e?.message); }
  }

  async check(prices, now) {
    const { hits, events, watches } = evaluate(await this.get("watches", []), prices, now, this.kin);
    if (events.length) {     // スマホへ送る前に残す。送れなくても、PCには届く
      const old = await this.get("events", { n: 0, list: [] });
      const add = events.map((h, k) => ({ n: old.n + 1 + k, ...h, at: now }));
      await this.store.put("events", { n: old.n + add.length, list: [...old.list, ...add].slice(-EVENTS) });
      await this.store.put("watches", watches);
    }
    const sent = [];
    for (const h of hits) {
      // 「どこかの駅」は、駅ごとに別の通知として残す（id が同じだと、前の駅の通知が消える）。ほかの駅は more に「駅:値段（:パーセント）」で並べる
      const r = await this.push({ kind: "hit", id: h.any ? `${h.id}/${h.s}` : h.id, i: h.i, s: h.s, sd: h.sd, op: h.op, t: h.t, v: h.v, ...(h.u ? { u: h.u, q: h.q } : {}), ...(h.any && h.more.length ? { more: h.more.map((x) => x.join(":")).join(",") } : {}), at: now }, now);
      if (r !== "sent") continue;    // 送れなければ印をつけず、次の回にもう一度試す
      const w = watches.find((w) => w.id === h.id); w.hit = h.any ? [...w.hit, ...placesOf(h)] : 1;
      sent.push({ ...h, at: now });
    }
    await this.store.put("watches", watches);
    if (sent.length) await this.store.put("log", [...sent, ...(await this.get("log", []))].slice(0, 50));
  }

  // 新しい版を置いたら、端末に1回だけ伝える。もう入っている版なら、アプリの側で黙って捨てる
  async announce() {
    const app = release(this.env);
    if (!app || app.code <= (await this.get("told", 0)) || !(await this.get("token"))) return;
    if ((await this.push({ kind: "update", code: app.code, name: app.name }, this.clock())) === "sent") await this.store.put("told", app.code);
  }

  async push(data, now) {
    const r = await this.fcm.send(await this.get("token"), Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])), now);
    if (r === "gone") await this.store.put("token", "");
    await this.store.put("lastPush", { r, at: now });
    return r;
  }

  // 登録ずみの鍵の指紋
  async book() { return { phone: await this.get("phoneKey", ""), pcs: (await this.get("pcs", [])).map((p) => p.mark) }; }

  // つながっているPC。指紋は返さない
  async pcs(me, now) {
    const pair = await this.get("pair", null), first = this.env.PC_KEY ? [{ id: "key", name: "", at: null, seen: null }] : [];
    return { pcs: [...first, ...(await this.get("pcs", [])).map(({ mark, ...p }) => p)].map((p) => ({ ...p, me: p.id === me })), until: pair && now < pair.until ? pair.until : 0, now };
  }

  // 番号が合えば、PCの指紋を登録する。違う、切れた、もう使った、の区別は教えない
  async pair(f, now) {
    const p = await this.get("pair", null), no = [403, { error: "bad code" }];
    if (!p) return no;
    if (now >= p.until) { await this.store.put("pair", null); return no; }
    if (!same(p.code, f.code)) { await this.store.put("pair", p.miss + 1 >= MISS ? null : { ...p, miss: p.miss + 1 }); return no; }
    await this.store.put("pair", null);
    const list = await this.get("pcs", []);
    if (list.some((x) => x.mark === f.mark)) return [200, { ok: true }];
    if (list.length >= MAX_PCS) return [409, { error: "full" }];
    await this.store.put("pcs", [...list, { id: idOf(f.mark), mark: f.mark, name: f.name, at: now, seen: now }]);
    return [200, { ok: true }];
  }

  // アプリからの操作。鍵の確認は index.js で済んでいる。me は頼んできたPCの名札
  async api(method, path, body, query = {}, me = null) {
    const now = this.clock(), key = `${method} ${path}`;
    if (key === "GET /state") { const s = await this.state(now); if (me !== "admin") await this.saw(s.watches); return [200, s]; }
    if (key === "GET /prices") {
      const st = await this.get("status", {});
      // まだ一度も読んでいない、または見張りがなく古いときだけ読む。間隔の下限は同じ
      if (!st.refused && now - (st.read ?? 0) > 900 && now - (st.tried ?? 0) >= READ_GAP) await this.read(now, st);
      return [200, { prices: await this.get("prices", null), status: await this.get("status", {}) }];
    }
    if (key === "PUT /watches") {
      // スマホは一覧を丸ごと送る。PCで足したばかりで、スマホがまだ受け取っていない見張りは、消さずに残す
      const old = await this.get("watches", []), saw = await this.get("phoneSaw", null), w = mergeWatches(body?.watches, old);
      if (!w) return [400, { error: "bad watches" }];
      const late = saw ? old.filter((o) => !saw.includes(o.id) && !w.some((x) => x.id === o.id)) : [], s = await this.save([...w, ...late].slice(0, MAX_WATCHES), now);
      await this.saw(s.watches);
      return [200, s];
    }
    // PC版。見張りは1件ずつ変え、スマホで足した分を消さない
    if (key === "GET /pc") {
      const list = await this.get("pcs", []), mine = list.find((p) => p.id === me);
      if (mine && now - mine.seen > SEEN_GAP) await this.store.put("pcs", list.map((p) => (p === mine ? { ...p, seen: now } : p)));
      const ev = await this.get("events", { n: 0, list: [] }), after = Number(query.after) || 0;
      return [200, { ...(await this.state(now)), seq: ev.n, events: ev.list.filter((e) => e.n > after), since: this.history?.since() ?? null }];
    }
    if (key === "PUT /watch") {
      const old = await this.get("watches", []), k = old.findIndex((w) => w.id === Number(body?.id));
      const w = mergeWatches(k < 0 ? [...old, body] : old.map((o, n) => (n === k ? body : o)), old);
      return w ? [200, await this.save(w, now)] : [400, { error: "bad watch" }];
    }
    if (key === "POST /watch/delete") return [200, await this.save((await this.get("watches", [])).filter((w) => w.id !== Number(body?.id)), now)];
    if (key === "GET /history") {
      if (!this.history || !query.name) return [400, { error: "bad history" }];
      return [200, this.history.read(query, now)];
    }
    // PCを番号で足す、一覧を見る、外す
    if (key === "GET /pcs") return [200, await this.pcs(me, now)];
    if (key === "POST /pcs/new") {
      if ((await this.get("pcs", [])).length >= MAX_PCS) return [409, { error: "full" }];
      const pair = { code: newCode(), until: now + LIFE, miss: 0 };      // 前の番号は、ここで使えなくなる
      await this.store.put("pair", pair);
      return [200, { code: pair.code, until: pair.until, now }];
    }
    if (key === "POST /pcs/drop") {
      const list = await this.get("pcs", []), rest = list.filter((p) => p.id !== body?.id);
      if (rest.length !== list.length) await this.store.put("pcs", rest);
      return [200, await this.pcs(me, now)];
    }
    if (key === "POST /pair") { const f = pairForm(body); return f ? this.pair(f, now) : [400, { error: "bad pair" }]; }
    // スマホが自分で作った鍵を登録する。1回だけ。同じ鍵をもう一度送るのはよい
    if (key === "PUT /key") {
      if (this.env.KEY_OPEN !== "1") return [403, { error: "closed" }];
      if (!/^[0-9a-f]{64}$/.test(body?.key ?? "")) return [400, { error: "bad key" }];
      const h = await digest(body.key), reg = await this.get("phoneKey", "");
      if (reg && !same(reg, h)) return [409, { error: "taken" }];
      if (!reg) await this.store.put("phoneKey", h);
      return [200, { ok: true }];
    }
    if (key === "POST /key/reset") { await this.store.put("phoneKey", ""); return [200, { ok: true }]; }
    if (key === "PUT /token") {
      if (typeof body?.token !== "string" || body.token.length < 20 || body.token.length > 4096) return [400, { error: "bad token" }];
      await this.store.put("token", body.token);
      return [200, { ok: true }];
    }
    if (key === "POST /test") {
      const x = sampleOf(body); if (x.s === ANY) x.s = spread(await this.get("prices", null), x, now, this.kin(x.i))[0]?.s;      // 0.7 は「どこかの駅」の番号のまま頼んでくる
      return [200, { result: await this.push({ kind: "test", ...("s" in x && !x.s ? {} : x) }, now) }];
    }
    if (key === "POST /retry") {
      const { refused, why, ...st } = await this.get("status", {});
      await this.store.put("status", st);
      if (now - (st.tried ?? 0) >= READ_GAP) await this.read(now, st);
      return [200, await this.state(now)];
    }
    return [404, { error: "not found" }];
  }

  async save(watches, now) {
    await this.store.put("watches", watches);
    const st = await this.get("status", {}), prices = await this.get("prices", null);
    if (prices && now - (st.read ?? 0) < 900) await this.check(prices, now);   // もう届いているなら、すぐ知らせる
    return this.state(now);
  }

  // スマホが受け取った見張りの番号。変わった時だけ書く
  async saw(watches) {
    const ids = watches.map((w) => w.id), old = await this.get("phoneSaw", null);
    if (!old || old.join() !== ids.join()) await this.store.put("phoneSaw", ids);
  }

  // any は「どこかの駅」を見張れる印。ps は、「どこかの駅」の見張りで、いまいちばん目標に近い駅
  async state(now) {
    const prices = await this.get("prices", null), best = (w) => { const b = spread(prices, w, now, this.kin(w.i))[0]; return { p: b?.p ?? null, ps: b?.s ?? "" }; };
    return {
      any: 1,
      watches: (await this.get("watches", [])).map((w) => ({ ...w, ...(w.s === ANY ? best(w) : { p: priceOf(prices, w, now) }) })),
      log: await this.get("log", []),
      status: await this.get("status", {}),
      device: Boolean(await this.get("token")),
      now,
    };
  }
}
