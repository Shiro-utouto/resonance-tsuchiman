// PC版の計算。画面にも通信にも触らない
export const STALE = 6 * 3600;                       // 秒。これより古い値段は使わない（見張り役と同じ）
export const PICK = { min: 120, top: 3 };            // PICKUP：120%以上の、上から3つ
export const OUTSIDE = "83000046";                   // 武林源（交子）。場所が分からないので地図には出さない

export const ANY = "0";                              // 「どこかの駅」の見張りの、駅の番号（見張り役と同じ）

// 値段は [値段, 更新時刻, パーセント, 上がり下がり]
export const read = (p) => (p ? { v: p[0], ti: p[1], q: p[2] ?? null, rise: p[3] ?? null } : null);
export const valueOf = (w, p) => (p ? (w.u === "pct" ? p[2] : p[0]) || null : null);
export const reached = (w, v) => v !== null && (w.op === "ge" ? v >= w.t : v <= w.t);

// 目標までの近さ。スマホ版の月と同じ境目
export function phase(w, v) {
  if (v === null) return "none";
  if (reached(w, v)) return "hit";
  const d = Math.abs(v - w.t) / w.t;
  return d <= 0.05 ? "soon" : d <= 0.15 ? "near" : "far";
}
const ORDER = { hit: 0, soon: 1, near: 2, far: 3, none: 4 };
// 見張りを、届いたもの、近いものから並べる。休みは最後
export function sortWatches(ws) {
  const key = (w) => { const v = valueOf(w, w.p), ph = phase(w, v); return [w.on ? 0 : 1, ORDER[ph], v === null || ph === "hit" ? 0 : Math.abs(v - w.t) / w.t]; };
  return ws.map((w, n) => ({ w, n, k: key(w) })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.n - b.n).map((x) => x.w);
}

// ある商品名の値段を駅ごとに1つずつ、売るなら高い順、買うなら安い順で返す。同じ名前で番号の違う品があれば、有利な方を取る
export function offers(prices, items, name, sd, now) {
  const out = new Map(), better = (a, b) => (sd === "sell" ? a > b : a < b);
  for (const [s, list] of Object.entries(prices?.[sd] ?? {})) for (const [i, p] of Object.entries(list)) {
    if (items[i] !== name || now - p[1] > STALE) continue;
    const o = out.get(s);
    if (!o || better(p[0], o.v)) out.set(s, { s, i, ...read(p) });
  }
  return [...out.values()].sort((a, b) => (sd === "sell" ? b.v - a.v : a.v - b.v) || a.s.localeCompare(b.s));
}
// 「どこかの駅」で、いま目標にいちばん近い駅。list は offers の答え
export function nearest(list, { op, u }) {
  const v = (o) => (u === "pct" ? o.q : o.v); let b = null;
  for (const o of list) if (v(o) !== null && (!b || (op === "ge" ? v(o) > v(b) : v(o) < v(b)))) b = o;
  return b;
}
// 行ける駅のうちの一番と、2位との差
export function best(list, off) {
  const go = list.filter((o) => !off.includes(o.s));
  return { top: go[0] ?? null, gap: go.length > 1 ? Math.abs(go[0].v - go[1].v) : null };
}

// 見張りに入れていない品も含めて、いま高く売れる商品
export function pickup(prices, items, off, now, { min, top } = PICK) {
  const m = new Map();
  for (const [s, list] of Object.entries(prices?.sell ?? {})) {
    if (off.includes(s)) continue;
    for (const [i, p] of Object.entries(list)) {
      const name = items[i];
      if (!name || !(p[2] >= min) || now - p[1] > STALE) continue;
      const o = m.get(name);
      if (!o || p[0] > o.v || (p[0] === o.v && p[2] > o.q)) m.set(name, { name, s, i, ...read(p) });
    }
  }
  return [...m.values()].sort((a, b) => b.q - a.q || b.v - a.v || a.name.localeCompare(b.name)).slice(0, top);
}

// 値段のある商品名の一覧。いちばん有利な値段を添える
export function goods(prices, items, sd, now) {
  const m = new Map();
  for (const list of Object.values(prices?.[sd] ?? {})) for (const [i, p] of Object.entries(list)) {
    const name = items[i];
    if (!name || now - p[1] > STALE) continue;
    const o = m.get(name);
    if (!o || (sd === "sell" ? p[0] > o.v : p[0] < o.v)) m.set(name, { name, ...read(p) });
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "ja"));
}
// 探す言葉。ひらがなでも、大文字小文字や全角半角が違っても見つかる
export const fold = (s) => s.normalize("NFKC").toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・]/g, "");

// お知らせ。PC用の記録と、それより前のスマホの記録をつなげて、新しい順にする
export function notices(events, log) {
  const first = events.length ? Math.min(...events.map((e) => e.at)) : Infinity;
  return [...events, ...log.filter((l) => l.at < first)].sort((a, b) => b.at - a.at || (b.n ?? 0) - (a.n ?? 0));
}
// 小窓に出す順。届いたもの、近いもの、PICKUP の順に並べる。mute はこのPCでは知らせない見張りで、届いても赤くしない
export function reel(watches, picks, mute = []) {
  const ws = sortWatches(watches.filter((w) => w.on)).map((w) => ({ kind: "watch", w, ph: phase(w, valueOf(w, w.p)), hush: mute.includes(w.id) }));
  return { list: [...ws, ...picks.map((p) => ({ kind: "pick", p }))], hit: ws.filter((x) => x.ph === "hit" && !x.hush) };
}
