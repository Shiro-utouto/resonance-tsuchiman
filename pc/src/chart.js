// 値動きのグラフの計算。画面にも通信にも触らない。記録は見張り役の /history の形（1日ごと、1時間ごと。記録のない時間は null）
const JST = 9 * 3600, DAY = 86400, HOUR = 3600;
export const RANGES = { d: [1, "1日"], w: [7, "1週間"], m: [30, "1か月"] };
export const GAP = 3.5 * HOUR;                       // これより長く記録がない所は、線をつながない

// 記録と、いまの値段（live）を、古い順の [{t, v, live?}] にする。記録は何時台かしか分からないので、その時間の真ん中に置く
export function points(h, { i, s, sd, u, op }, live, end) {
  const out = [];
  // op があれば「どこかの駅」。駅と番号を問わず、その時間の一番高い（以下で待つなら一番安い）値段を1つずつにする
  const at = new Map(), put = (t0, v) => { const p = op && at.get(t0); if (p) { if (op === "ge" ? v > p.v : v < p.v) p.v = v; return; } const q = { t: Math.min(t0 + HOUR / 2, end), t0, v }; at.set(t0, q); out.push(q); };
  for (const d of h?.days ?? []) for (const r of d.rows) {
    if ((!op && (r.i !== i || r.s !== s)) || r.sd !== sd) continue;
    (u === "pct" ? r.q : r.p).forEach((v, k) => { const t0 = d.day * DAY - JST + k * HOUR; if (v !== null && t0 <= end) put(t0, v); });
  }
  out.sort((a, b) => a.t - b.t);
  const v = live && (u === "pct" ? live.q : live.v);
  if (!v) return out;
  return [...out.filter((p) => p.t0 + HOUR <= live.ti), { t: live.ti, v, live: true }];     // いまの値段と同じ時間の記録は、いまの値段に替える
}
// 全部の駅を合わせた、直近の days 日でいちばん高い（買うなら安い）値段。list はいまの値段（offers の形）、h は駅を決めずに聞いた記録
// → {s, t, v, live?, kept（記録が1つでもあるか）, since（記録が days 日に足りない時だけ、記録を始めた日）}。同じ値段なら新しい方
export function peak(h, sd, list, end, days = 7) {
  const from = end - days * DAY, start = h?.since === null || h?.since === undefined ? null : h.since * DAY - JST; let top = null, kept = false;
  const see = (p) => { if (!top || (p.v === top.v ? p.t > top.t : sd === "buy" ? p.v < top.v : p.v > top.v)) top = p; };
  for (const d of h?.days ?? []) for (const r of d.rows) {
    if (r.sd !== sd) continue;
    r.p.forEach((v, k) => { const t = d.day * DAY - JST + k * HOUR; if (v !== null && t + HOUR / 2 >= from && t <= end) { kept = true; see({ s: r.s, t, v }); } });
  }
  for (const o of list) see({ s: o.s, t: o.ti, v: o.v, live: true });
  return top && { ...top, kept, since: start !== null && start + DAY > from ? start : null };
}
// 見る期間で切る。記録がまだ足りない時は、ある分だけに縮める（1日より短くはしない）。short は、縮めたかどうか
export function cut(pts, days, end) {
  const want = end - days * DAY, first = pts[0]?.t ?? end, from = Math.max(want, Math.min(first - HOUR / 2, end - DAY));
  return { pts: pts.filter((p) => p.t >= from), from, end, short: first > want + GAP };
}
// 最高、最安、いま。pos は、いまが最安（0）と最高（1）の間のどこか
export function stats(pts) {
  if (!pts.length) return null;
  let hi = pts[0], lo = pts[0]; for (const p of pts) { if (p.v >= hi.v) hi = p; if (p.v <= lo.v) lo = p; }
  const last = pts.at(-1), now = last.live ? last : null;
  return { hi, lo, now, pos: now && hi.v > lo.v ? (now.v - lo.v) / (hi.v - lo.v) : null };
}
export const place = (pos) => (pos === null ? "動きなし" : pos >= 0.995 ? "いちばん高い" : pos <= 0.005 ? "いちばん安い" : pos >= 2 / 3 ? "高い方" : pos <= 1 / 3 ? "安い方" : "まん中あたり");
// 縦の範囲。目標が遠すぎて値動きがつぶれる時は、目標を外に置く（out に上か下かを返す）
export function scale(pts, goals = []) {
  const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max((hi - lo) * 0.16, hi * 0.004); let a = lo - pad, b = hi + pad; const base = b - a, out = {};
  for (const g of [...goals].sort((x, y) => Math.max(a - x, x - b) - Math.max(a - y, y - b))) { const na = Math.min(a, g - pad), nb = Math.max(b, g + pad); if (base / (nb - na) >= 0.4) { a = na; b = nb; } else out[g] = g > b ? "up" : "down"; }
  return { a: Math.max(0, a), b, out };
}
// 切りのよい目盛りを、4本まで
export function ticks(a, b) {
  let s = 10 ** Math.floor(Math.log10((b - a) / 4)); for (const k of [1, 2, 5, 10, 20]) if (Math.floor(b / (s * k)) - Math.ceil(a / (s * k)) < 4) { s *= k; break; }
  const o = []; for (let k = Math.ceil(a / s); k * s <= b; k++) o.push(Math.round(k * s * 100) / 100); return o;
}
// 横の目盛り。1日なら6時間おき、長ければ日ごと
export function times(from, end) {
  const d = (end - from) / DAY, step = d <= 1.3 ? 6 * HOUR : d <= 2.5 ? 12 * HOUR : d <= 8 ? DAY : d <= 16 ? 2 * DAY : 5 * DAY, o = [];
  for (let t = Math.ceil((from + JST) / step) * step - JST; t <= end; t += step) o.push({ t, ...when(t), day: (t + JST) % DAY === 0 }); return o;
}
export function when(t) { const d = new Date((t + JST) * 1000); return { mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours() }; }
// 0〜100 の枠の中の線。離れた所は切り、1つだけの点は点として残す
export function path(pts, x, y) {
  const r = (n) => Math.round(n * 100) / 100; let o = "", last = null;
  pts.forEach((p, k) => { const join = last && p.t - last.t <= GAP, alone = !join && !(pts[k + 1] && pts[k + 1].t - p.t <= GAP); o += `${join ? "L" : "M"}${r(x(p.t))} ${r(y(p.v))}${alone ? "h0" : ""}`; last = p; }); return o;
}
// ある時刻にいちばん近い点の番号
export function near(pts, t) { let b = -1, d = Infinity; pts.forEach((p, k) => { const e = Math.abs(p.t - t); if (e <= d) { d = e; b = k; } }); return b; }
