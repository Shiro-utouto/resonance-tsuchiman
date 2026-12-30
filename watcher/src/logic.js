// 値段の読み取りと、目標に届いたかの判定。外との通信はしない。

export const READ_GAP = 280;        // 秒。相場チェッカーを読む間隔の下限（5分ごとの起動が少し早まっても通す）
export const STALE = 6 * 3600;      // 秒。これより古い値段は使わない（何か月も更新のない駅がある）
export const MAX_WATCHES = 50;

const isId = (x) => typeof x === "string" && /^\d{1,12}$/.test(x);

// 相場チェッカーの答えを {buy:{駅:{商品:[値段,更新時刻,パーセント,上がり下がり]}}, sell:{...}} に縮める。
// パーセントは相場チェッカーの画面に出る数字と同じ（quota の100倍を丸めたもの）。分からなければ付けない。
// 上がり下がりは is_rise（1 上がり、0 下がり）。パーセントが分かるときだけ、その後ろに付ける。
// 向きはプレイヤーから見たもの。sellItems は駅が売る品なので「買う値段」、buyItems は「売る値段」。
export function compact(body, now) {
  if (!body || !Array.isArray(body.stations) || !body.stations.length) throw new Error("empty");
  const out = { buy: {}, sell: {} };
  let n = 0;
  for (const st of body.stations) {
    if (!st || !isId(String(st.stationId))) continue;
    for (const [side, items] of [["buy", st.sellItems], ["sell", st.buyItems]]) {
      if (!Array.isArray(items)) continue;
      for (const it of items) {
        const id = String(it?.itemId), price = Number(it?.price), ti = Number(it?.ti);
        if (!isId(id) || !(price > 0) || !(ti > 0) || now - ti > STALE) continue;
        const pct = Math.round(Number(it.quota) * 100);
        const rise = it.is_rise === undefined || it.is_rise === null ? [] : [Number(it.is_rise) > 0 ? 1 : 0];
        (out[side][st.stationId] ??= {})[id] = [Math.round(price * 100) / 100, ti, ...(pct > 0 && pct < 1e4 ? [pct, ...rise] : [])];
        n++;
      }
    }
  }
  if (!n) throw new Error("empty");
  return out;
}

export const priceOf = (prices, w, now) => {
  const p = prices?.[w.sd]?.[w.s]?.[w.i];
  return p && now - p[1] <= STALE ? p : null;
};

// 「どこかの駅」の見張りは、駅の番号を ANY にする。項目を足さないのは、0.7 までのスマホが、見張りを決まった項目だけで丸ごと送り返すから
export const ANY = "0";
// その向きの値段を、駅ごとに1つずつ、目標に有利な順で返す。ids は同じ商品名の番号（駅ごとに番号が違うので、まとめて見る）
export function spread(prices, w, now, ids) {
  const good = (a, b) => (w.op === "ge" ? a > b : a < b), out = [];
  for (const [s, items] of Object.entries(prices?.[w.sd] ?? {})) {
    let b = null;
    for (const i of ids) { const p = items[i], v = p && now - p[1] <= STALE ? valueOf(w, p) : undefined; if (v !== undefined && (!b || good(v, b.v))) b = { s, i, p, v }; }
    if (b) out.push(b);
  }
  return out.sort((a, b) => (a.v === b.v ? a.s.localeCompare(b.s) : good(a.v, b.v) ? -1 : 1));
}

// 目標と比べる数。u が "pct" の見張りはパーセント、それ以外は値段
export const valueOf = (w, p) => (w.u === "pct" ? p?.[2] : p?.[0]);

export const reached = (w, price) => (w.op === "ge" ? price >= w.t : price <= w.t);

// 新しく目標に届いた見張りを返す。値段が分からないときは、前の状態のまま何もしない。
// hit は「スマホへもう知らせた」、ev は「PC用の知らせにもう残した」の印。片方の失敗がもう片方に響かないよう、分けて持つ。
// 目標から外れるとどちらも消えるので、また届けば知らせる。
// 「どこかの駅」の hit と ev は、知らせた駅の番号の並び。駅ごとに消えたり付いたりする。新しく届いた駅は1つの知らせにまとめる。
const off = ({ ev, ...w }) => ({ ...w, hit: 0 });
const bundle = (w, l) => ({ id: w.id, i: l[0].i, s: l[0].s, sd: w.sd, op: w.op, t: w.t, v: l[0].p[0], ti: l[0].p[1], ...(w.u ? { u: w.u, q: l[0].v } : {}), any: 1, more: l.slice(1).map((x) => [x.s, x.p[0], ...(w.u ? [x.v] : [])]) });
export const placesOf = (h) => [h.s, ...h.more.map((x) => x[0])];
export function evaluate(watches, prices, now, kin = (i) => [i]) {
  const hits = [], events = [], next = [];
  for (const w of watches) {
    if (!w.on) { next.push(off(w)); continue; }
    if (w.s === ANY) {
      const all = spread(prices, w, now, kin(w.i)), here = all.filter((x) => reached(w, x.v)), gone = all.filter((x) => !reached(w, x.v)).map((x) => x.s);
      const still = (l) => (Array.isArray(l) ? l.filter((s) => !gone.includes(s)) : []), hit = still(w.hit), ev = still(w.ev);     // 値段の分からない駅は、前のまま
      const a = here.filter((x) => !hit.includes(x.s)), b = here.filter((x) => !ev.includes(x.s));
      if (a.length) hits.push(bundle(w, a));
      if (b.length) events.push(bundle(w, b));
      next.push({ ...w, hit, ev: [...ev, ...b.map((x) => x.s)] });
      continue;
    }
    const p = priceOf(prices, w, now), v = valueOf(w, p);
    if (v === undefined) { next.push(w); continue; }
    if (!reached(w, v)) { next.push(off(w)); continue; }
    const h = { id: w.id, i: w.i, s: w.s, sd: w.sd, op: w.op, t: w.t, v: p[0], ti: p[1], ...(w.u ? { u: w.u, q: v } : {}) };
    if (!w.hit) hits.push(h);
    if (!(w.ev ?? w.hit)) events.push(h);   // ev のない前からの見張りは、hit と同じとみなす
    next.push({ ...w, ev: 1 });
  }
  return { hits, events, watches: next };
}

// アプリから届いた見張りの一覧を確かめる。条件が変わっていないものは「もう知らせた」の印を引き継ぐ。
export function mergeWatches(input, old) {
  if (!Array.isArray(input) || input.length > MAX_WATCHES) return null;
  const seen = new Set(), out = [];
  for (const x of input) {
    const w = { id: Number(x?.id), i: String(x?.i), s: String(x?.s), sd: x?.sd, op: x?.op, t: Number(x?.t), on: x?.on ? 1 : 0, hit: 0, ...(x?.u ? { u: x.u } : {}) };
    if (!Number.isSafeInteger(w.id) || w.id < 1 || seen.has(w.id) || !isId(w.i) || !isId(w.s)) return null;
    if (!["buy", "sell"].includes(w.sd) || !["ge", "le"].includes(w.op) || !(w.t > 0 && w.t < 1e8)) return null;
    if (w.u && (w.u !== "pct" || !Number.isInteger(w.t) || w.t > 999)) return null;
    seen.add(w.id);
    const o = old.find((o) => o.id === w.id);
    if (o && w.on && o.on && ["i", "s", "sd", "op", "t", "u"].every((k) => o[k] === w[k])) { w.hit = o.hit; if (o.ev !== undefined) w.ev = o.ev; }
    out.push(w);
  }
  return out;
}
